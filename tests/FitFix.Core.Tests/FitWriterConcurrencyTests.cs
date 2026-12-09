using FitFix.Core.Fit;
using FitFix.Core.Tests.Fixtures;

namespace FitFix.Core.Tests;

/// <summary>
/// The API encodes a file per request and requests overlap (AD-3), so one result has to give one
/// file whatever else the process has encoded before or at the same time. Two entries of
/// <c>deferred-work.md</c> suspected the SDK's encoder of shared state (fixture hashes that moved
/// when the suite ran in parallel, story 1.5; a power field read back as 65535, story 2.3). They
/// were right, and it is not about threads: the SDK has a <b>process-wide</b> defect — once any
/// encode has written a record that lost a field the previous one had, every later encode writes
/// that field, as the invalid value, on records that never had it. A repair does exactly that to
/// power (FR-6), so the first repaired file of a process with power zones poisoned every later
/// file without power. <c>FitActivityWriter</c> now writes one set of fields per file.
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
    public void One_result_decodes_to_the_same_activity_whatever_the_process_encoded_before()
    {
        var result = RepairedRun(withGpsFailure: true);

        var first = Decode(result);
        FitActivityWriter.WriteToArray(RepairedRun(withGpsFailure: false));
        var again = Decode(result);

        Assert.True(first.SequenceEqual(again), "the same result decoded differently after other encodes");
    }

    [Fact]
    public void Encoding_the_same_result_on_many_threads_gives_the_same_activity_every_time()
    {
        var result = RepairedRun();
        var expected = Decode(result);

        var different = 0;
        Parallel.For(
            0,
            64,
            new ParallelOptions { MaxDegreeOfParallelism = 16 },
            _ =>
            {
                if (!Decode(result).SequenceEqual(expected))
                    Interlocked.Increment(ref different);
            });

        Assert.Equal(0, different);
    }

    [Fact]
    public void Encoding_different_results_at_once_does_not_mix_them_up()
    {
        var results = Enumerable.Range(0, 8).Select(i => RepairedRun(withGpsFailure: i % 2 == 0, stripSensors: i % 4 >= 2)).ToArray();
        var expected = results.Select(Decode).ToArray();

        var failures = 0;
        Parallel.For(
            0,
            results.Length * 8,
            new ParallelOptions { MaxDegreeOfParallelism = 16 },
            i =>
            {
                if (!Decode(results[i % results.Length]).SequenceEqual(expected[i % results.Length]))
                    Interlocked.Increment(ref failures);
            });

        Assert.Equal(0, failures);
    }
}
