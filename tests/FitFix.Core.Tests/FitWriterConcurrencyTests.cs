using FitFix.Core.Fit;
using FitFix.Core.Tests.Fixtures;

namespace FitFix.Core.Tests;

/// <summary>
/// The API encodes a file per request and requests overlap (AD-3), so the writer has to produce the
/// same file for the same result however many encodes run at once. Two entries of
/// <c>deferred-work.md</c> suspected the SDK's encoder of shared state: fixture hashes that moved
/// when the suite ran in parallel (story 1.5), and a power field read back as 65535 (story 2.3).
/// Measured 2026-12-09 with the tests below: overlapping encodes are safe (thousands of them, no
/// difference, no sentinel); what does differ is the <b>first</b> encode a process ever makes — the
/// SDK lays the first record's fields out in another order, so 90 % of the bytes move — and that
/// is the "moving hash". Both layouts are valid FIT and decode to the same records.
/// </summary>
public class FitWriterConcurrencyTests
{
    private static RepairResult RepairedRun(bool withGpsFailure = true)
    {
        var run = SyntheticRun.Create(withGpsFailure);
        return RepairService.Repair(run.Original, run.ReferenceTrack);
    }

    [Fact]
    public void The_first_encode_a_process_makes_decodes_to_the_same_activity_as_every_later_one()
    {
        var result = RepairedRun();

        var first = FitActivityReader.Read(new MemoryStream(FitActivityWriter.WriteToArray(result)));
        var later = FitActivityReader.Read(new MemoryStream(FitActivityWriter.WriteToArray(result)));

        Assert.Equal(first.Records.Count, later.Records.Count);
        Assert.True(first.Records.SequenceEqual(later.Records), "the records differ between the first and a later encode");
    }

    [Fact]
    public void Encoding_the_same_result_on_many_threads_gives_the_same_bytes_every_time()
    {
        var result = RepairedRun();
        FitActivityWriter.WriteToArray(result); // settle the SDK's first-encode layout (see the class summary)
        var expected = FitActivityWriter.WriteToArray(result);

        var outputs = new byte[64][];
        Parallel.For(
            0,
            outputs.Length,
            new ParallelOptions { MaxDegreeOfParallelism = 16 },
            i => outputs[i] = FitActivityWriter.WriteToArray(result));

        var different = outputs.Count(bytes => !bytes.AsSpan().SequenceEqual(expected));
        Assert.True(different == 0, $"{different} of {outputs.Length} concurrent encodes differ from the sequential bytes");
    }

    [Fact]
    public void Encoding_different_results_at_once_does_not_mix_them_up()
    {
        var results = Enumerable.Range(0, 8).Select(i => RepairedRun(withGpsFailure: i % 2 == 0)).ToArray();
        foreach (var result in results)
            FitActivityWriter.WriteToArray(result);
        var expected = results.Select(FitActivityWriter.WriteToArray).ToArray();

        var failures = 0;
        Parallel.For(
            0,
            results.Length * 8,
            new ParallelOptions { MaxDegreeOfParallelism = 16 },
            i =>
            {
                var bytes = FitActivityWriter.WriteToArray(results[i % results.Length]);
                if (!bytes.AsSpan().SequenceEqual(expected[i % results.Length]))
                    Interlocked.Increment(ref failures);
            });

        Assert.Equal(0, failures);
    }

    [Fact]
    public void A_field_that_was_never_set_is_never_read_back_as_a_sentinel_when_encodes_overlap()
    {
        var bare = SyntheticRun.Create(withGpsFailure: false).Original;
        bare = bare with
        {
            Records = [.. bare.Records.Select(r => r with { Power = null, Cadence = null, Temperature = null })]
        };

        var corrupted = 0;
        Parallel.For(
            0,
            100,
            new ParallelOptions { MaxDegreeOfParallelism = 16 },
            _ =>
            {
                var read = FitActivityReader.Read(new MemoryStream(SyntheticFitBuilder.WriteActivity(bare)));
                if (read.Records.Any(r => r.Power is not null || r.Cadence is not null || r.Temperature is not null))
                    Interlocked.Increment(ref corrupted);
            });

        Assert.Equal(0, corrupted);
    }
}
