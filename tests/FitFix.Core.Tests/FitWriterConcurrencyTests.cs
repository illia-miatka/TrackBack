using FitFix.Core.Fit;
using FitFix.Core.Tests.Fixtures;

namespace FitFix.Core.Tests;

/// <summary>
/// The API encodes a file per request and requests overlap (AD-3), so one result has to give one
/// file whatever else the process has encoded before or at the same time. Two entries of
/// <c>deferred-work.md</c> suspected the SDK's encoder of shared state (fixture hashes that moved
/// when the suite ran in parallel, story 1.5; a power field read back as 65535, story 2.3). They
/// were right, and it is not about threads: the SDK has a <b>process-wide</b> defect — once any
/// encode has fitted a message that lacks a field into the definition of one that had it, every
/// later message of that type is born with the field, as the invalid value. A repair does exactly
/// that to power (FR-6), so the first repaired file of a process with power zones poisoned every
/// later file without power. <c>FitMessageEncoder</c> states a definition for every change of
/// fields, so there is never a gap for the SDK to fill.
/// </summary>
public class FitWriterConcurrencyTests
{
    private static RepairResult RepairedRun(bool withGpsFailure = true, bool stripSensors = false)
    {
        var run = SyntheticRun.Create(withGpsFailure);
        var original = stripSensors
            ? run.Original with
            {
                Records = [.. run.Original.Records.Select(r => r with { Power = null, Cadence = null, Temperature = null })]
            }
            : run.Original;
        return RepairService.Repair(original, run.ReferenceTrack);
    }

    /// <summary>The field numbers the <c>record</c> definitions of a file declare.</summary>
    private static HashSet<byte> RecordFieldNumbers(byte[] file)
    {
        var numbers = new HashSet<byte>();
        var decoder = new Dynastream.Fit.Decode();
        decoder.MesgDefinitionEvent += (_, e) =>
        {
            if (e.mesgDef.GlobalMesgNum == Dynastream.Fit.MesgNum.Record)
                foreach (var field in e.mesgDef.GetFields())
                    numbers.Add(field.Num);
        };
        decoder.Read(new MemoryStream(file));
        return numbers;
    }

    private const byte PowerField = 7;
    private const byte CadenceField = 4;
    private const byte TemperatureField = 13;

    private static IReadOnlyList<ActivityRecord> Decode(RepairResult result) =>
        FitActivityReader.Read(new MemoryStream(FitActivityWriter.WriteToArray(result))).Records;

    private static (List<Dynastream.Fit.LapMesg> Laps, Dynastream.Fit.SessionMesg Session) Summaries(byte[] file)
    {
        var laps = new List<Dynastream.Fit.LapMesg>();
        Dynastream.Fit.SessionMesg? session = null;
        var decoder = new Dynastream.Fit.Decode();
        var broadcaster = new Dynastream.Fit.MesgBroadcaster();
        decoder.MesgEvent += broadcaster.OnMesg;
        broadcaster.LapMesgEvent += (_, e) => laps.Add(new Dynastream.Fit.LapMesg(e.mesg));
        broadcaster.SessionMesgEvent += (_, e) => session = new Dynastream.Fit.SessionMesg(e.mesg);
        decoder.Read(new MemoryStream(file));
        return (laps, session!);
    }

    /// <summary>
    /// A result whose second half states less than its first: no altitude on the records, and a
    /// second lap and a session with no average speed or heart rate — as a lap that was nothing but
    /// a pause, or an activity measured without a sensor, states them.
    /// </summary>
    private static RepairResult WithAbsentFields(RepairResult result)
    {
        var half = result.Records.Count / 2;
        var total = result.Summary.Total;
        var bare = total with
        {
            AverageSpeedMetersPerSecond = null,
            MaximumSpeedMetersPerSecond = null,
            AverageHeartRate = null,
            MaximumHeartRate = null,
            ElevationGainMeters = null,
            ElevationLossMeters = null
        };
        return new RepairResult
        {
            Records = [.. result.Records.Select((r, i) => i < half ? r : r with { Altitude = null })],
            Report = result.Report,
            Alignment = result.Alignment,
            CleanedOriginal = result.CleanedOriginal,
            Summary = result.Summary with
            {
                Total = bare,
                Laps =
                [
                    total with { FirstRecord = 0, LastRecord = half },
                    bare with { FirstRecord = half, LastRecord = result.Records.Count - 1 }
                ]
            }
        };
    }

    [Fact]
    public void A_field_one_message_has_and_the_next_lacks_stays_out_of_the_file_and_of_every_later_message()
    {
        var file = FitActivityWriter.WriteToArray(WithAbsentFields(RepairedRun()));

        var (laps, session) = Summaries(file);
        Assert.NotNull(laps[0].GetAvgSpeed());
        Assert.Null(laps[1].GetAvgSpeed());
        Assert.Null(laps[1].GetAvgHeartRate());
        Assert.Null(laps[1].GetTotalAscent());
        Assert.Null(session.GetAvgSpeed());

        var records = FitActivityReader.Read(new MemoryStream(file)).Records;
        Assert.NotNull(records[0].Altitude);
        Assert.Null(records[^1].Altitude);

        // The SDK's shared templates, which every message built from now on is copied from.
        var lap = new Dynastream.Fit.LapMesg();
        Assert.Null(lap.GetAvgSpeed());
        Assert.Null(lap.GetEnhancedAvgSpeed());
        Assert.Null(lap.GetAvgHeartRate());
        Assert.Null(lap.GetTotalAscent());
        var record = new Dynastream.Fit.RecordMesg();
        Assert.Null(record.GetAltitude());
        Assert.Null(record.GetEnhancedAltitude());
        Assert.Null(record.GetPower());
        Assert.Null(new Dynastream.Fit.SessionMesg().GetAvgSpeed());
    }

    [Fact]
    public void A_file_with_power_for_a_stretch_does_not_give_power_to_the_next_file_that_has_none()
    {
        // The repair drops the power the device derived from a dead GPS, so this result has power on
        // some records and none on others: the pattern that poisoned the SDK.
        var withDroppedPower = RepairedRun(withGpsFailure: true);
        Assert.Contains(withDroppedPower.Records, r => r.Power is not null);
        Assert.Contains(withDroppedPower.Records, r => r.Power is null);
        FitActivityWriter.WriteToArray(withDroppedPower);

        var bare = RepairedRun(withGpsFailure: true, stripSensors: true);
        Assert.DoesNotContain(bare.Records, r => r.Power is not null);

        // The file itself: a sensor the activity never had is not a field of its records at all.
        var fields = RecordFieldNumbers(FitActivityWriter.WriteToArray(bare));
        Assert.DoesNotContain(PowerField, fields);
        Assert.DoesNotContain(CadenceField, fields);
        Assert.DoesNotContain(TemperatureField, fields);
        Assert.DoesNotContain(Decode(bare), r => r.Power is not null);
    }

    [Fact]
    public void A_record_without_power_in_a_file_that_has_some_reads_back_as_no_power_and_not_as_a_sentinel()
    {
        var written = Decode(RepairedRun(withGpsFailure: true));

        Assert.Contains(written, r => r.Power is not null);
        Assert.All(written, r => Assert.NotEqual((ushort?)ushort.MaxValue, r.Power));
    }

    [Fact]
    public void One_result_gives_the_same_bytes_whatever_the_process_encoded_before()
    {
        var result = RepairedRun(withGpsFailure: true);

        var first = FitActivityWriter.WriteToArray(result);
        FitActivityWriter.WriteToArray(RepairedRun(withGpsFailure: false));
        FitActivityWriter.WriteToArray(WithAbsentFields(result));

        Assert.Equal(first, FitActivityWriter.WriteToArray(result));
    }

    [Fact]
    public void Encoding_different_results_at_once_does_not_mix_them_up()
    {
        var results = Enumerable.Range(0, 8)
            .Select(i => RepairedRun(withGpsFailure: i % 2 == 0, stripSensors: i % 4 >= 2))
            .Select((result, i) => i >= 4 ? WithAbsentFields(result) : result)
            .ToArray();
        var expected = results.Select(FitActivityWriter.WriteToArray).ToArray();

        var failures = 0;
        Parallel.For(
            0,
            results.Length * 8,
            new ParallelOptions { MaxDegreeOfParallelism = 16 },
            i =>
            {
                var written = FitActivityWriter.WriteToArray(results[i % results.Length]);
                if (!written.AsSpan().SequenceEqual(expected[i % results.Length]))
                    Interlocked.Increment(ref failures);
            });

        Assert.Equal(0, failures);
    }
}
