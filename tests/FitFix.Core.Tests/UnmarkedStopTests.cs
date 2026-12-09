using FitFix.Core;
using FitFix.Core.Tests.Fixtures;

namespace FitFix.Core.Tests;

/// <summary>
/// A watch that records no cadence and no pause marks cannot say the athlete stopped for a light,
/// so a spell of standing still looks the same as a frozen GPS — until the positions leave the
/// spot. A freeze ends with a jump to where the athlete has got to; a stop ends with the next
/// step from the place it stood (measured 2026-12-09: a real 5 km original with a three-minute
/// stop at 446 s had everything after it condemned as frozen, so no position anchored anything and
/// the whole run was estimated).
/// </summary>
public class UnmarkedStopTests
{
    private const int StopStart = 600;
    private const int StopSeconds = 200;

    private static OriginalActivity WithoutCadence(OriginalActivity activity) =>
        activity with { Records = [.. activity.Records.Select(record => record with { Cadence = null })] };

    /// <summary>The run, but the athlete stands still for <see cref="StopSeconds"/> from <see cref="StopStart"/>, then goes on from there.</summary>
    private static OriginalActivity StopAndGo(SyntheticRun run)
    {
        var records = run.Original.Records;
        var moved = records.Select((record, index) =>
        {
            var source = index < StopStart ? index : index < StopStart + StopSeconds ? StopStart : index - StopSeconds;
            var position = records[source];
            return record with { Latitude = position.Latitude, Longitude = position.Longitude };
        }).ToArray();
        return WithoutCadence(run.Original with { Records = moved });
    }

    /// <summary>The run, but the GPS repeats one place for <see cref="StopSeconds"/> and then jumps to where the athlete is.</summary>
    private static OriginalActivity FreezeAndRecover(SyntheticRun run)
    {
        var records = run.Original.Records;
        var moved = records.Select((record, index) =>
        {
            var source = index is >= StopStart and < StopStart + StopSeconds ? StopStart : index;
            var position = records[source];
            return record with { Latitude = position.Latitude, Longitude = position.Longitude };
        }).ToArray();
        return WithoutCadence(run.Original with { Records = moved });
    }

    [Fact]
    public void A_stop_the_athlete_walks_away_from_is_not_a_frozen_gps()
    {
        var activity = StopAndGo(SyntheticRun.Create());

        // The fixture's own GPS failure is still in it, pushed back by the stop, and is the only
        // stall there is: nothing may be found at the stop itself.
        var stall = GpsStallDetector.Detect(activity, SyntheticRun.Options);

        Assert.NotNull(stall);
        Assert.InRange(stall!.Value, SyntheticRun.GpsFailureSeconds + StopSeconds - 30, SyntheticRun.GpsFailureSeconds + StopSeconds + 120);
    }

    [Fact]
    public void A_freeze_that_ends_in_a_jump_is_still_a_frozen_gps()
    {
        var activity = FreezeAndRecover(SyntheticRun.Create());

        var stall = GpsStallDetector.Detect(activity, SyntheticRun.Options);

        Assert.NotNull(stall);
        Assert.InRange(stall!.Value, StopStart - 5, StopStart + 100);
    }
}
