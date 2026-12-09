using FitFix.Core.Tests.Fixtures;

namespace FitFix.Core.Tests;

/// <summary>
/// Story 6.1: the device's own distance stops growing while the athlete is not known to have
/// stopped — the signal that its measuring broke when the positions alone still look like a run.
/// </summary>
public class DeviceDistanceStallTests
{
    private static readonly AlignmentOptions Options = SyntheticRun.Options;

    /// <summary>The fixture's honest run with the device distance standing still in a window.</summary>
    private static OriginalActivity StuckBetween(double fromSeconds, double toSeconds, byte? cadence)
    {
        var original = SyntheticRun.Create(withGpsFailure: false).Original;
        var stuckAt = original.Records.First(r => original.SecondsFromStart(r) >= fromSeconds).Distance;

        return original with
        {
            Records =
            [
                .. original.Records.Select(record =>
                {
                    var seconds = original.SecondsFromStart(record);
                    if (seconds < fromSeconds || seconds >= toSeconds)
                        return record;
                    return record with { Distance = stuckAt, Cadence = cadence };
                })
            ]
        };
    }

    [Fact]
    public void A_distance_that_never_moves_again_is_one_run_to_the_end_of_the_activity()
    {
        var original = StuckBetween(1_200, 99_999, cadence: null);

        var run = Assert.Single(DeviceDistanceStall.Runs(original, Options));

        Assert.Equal(1_200, run.FromSeconds, 1.0);
        Assert.Equal(original.ElapsedSeconds, run.ToSeconds, 1e-9);
    }

    [Fact]
    public void A_distance_that_resumes_ends_its_run_at_the_first_record_that_grows()
    {
        var original = StuckBetween(1_200, 1_400, cadence: 85);

        var run = Assert.Single(DeviceDistanceStall.Runs(original, Options));

        Assert.Equal(1_200, run.FromSeconds, 1.0);
        Assert.Equal(1_400, run.ToSeconds, 1.0);
    }

    [Fact]
    public void A_stand_with_a_cadence_of_zero_is_a_runner_at_a_light_and_not_a_run()
    {
        Assert.Empty(DeviceDistanceStall.Runs(StuckBetween(1_200, 1_400, cadence: 0), Options));
    }

    [Fact]
    public void A_stand_shorter_than_the_stall_minimum_is_not_a_run()
    {
        var seconds = Options.StallMinimumSeconds - 10;

        Assert.Empty(DeviceDistanceStall.Runs(StuckBetween(1_200, 1_200 + seconds, cadence: 85), Options));
    }

    [Fact]
    public void The_distance_of_a_pause_is_not_a_run()
    {
        // The file says outright that the athlete stopped (AD-7).
        var original = StuckBetween(1_200, 1_500, cadence: null) with
        {
            Pauses = [new PauseInterval(SyntheticRun.StartTime.AddSeconds(1_195), SyntheticRun.StartTime.AddSeconds(1_505))]
        };

        Assert.Empty(DeviceDistanceStall.Runs(original, Options));
    }

    [Fact]
    public void An_honest_run_has_no_run_and_neither_does_one_that_recorded_no_distance()
    {
        var honest = SyntheticRun.Create(withGpsFailure: false).Original;
        var withoutDistance = honest with { Records = [.. honest.Records.Select(r => r with { Distance = null })] };

        Assert.Empty(DeviceDistanceStall.Runs(honest, Options));
        Assert.Empty(DeviceDistanceStall.Runs(withoutDistance, Options));
    }

    [Fact]
    public void Positions_that_wander_while_the_distance_stands_still_are_a_froze_break_with_no_positions_in_it()
    {
        // The real 4 km file: the distance field stops, the positions go on looking like a run.
        var original = StuckBetween(1_200, 99_999, cadence: null);

        var reading = OriginalGps.Read(original, Options);

        var broken = Assert.Single(reading.Breaks);
        Assert.Equal(GpsBreakKind.Froze, broken.Kind);
        Assert.Equal(1_200, broken.FromSeconds, 2.0);
        Assert.Equal(original.ElapsedSeconds, broken.ToSeconds, 1e-9);
        for (var i = 0; i < reading.TrustedPositions.Count; i++)
        {
            var seconds = original.SecondsFromStart(original.Records[i]);
            Assert.Equal(seconds < 1_200, reading.TrustedPositions[i] is not null);
        }
    }

    [Fact]
    public void A_distance_that_resumes_is_a_froze_break_between_the_positions_either_side_of_it()
    {
        var original = StuckBetween(1_200, 1_400, cadence: 85);

        var broken = Assert.Single(OriginalGps.Read(original, Options).Breaks);

        Assert.Equal(GpsBreakKind.Froze, broken.Kind);
        Assert.Equal(1_200, broken.FromSeconds, 2.0);
        Assert.Equal(1_400, broken.ToSeconds, 2.0);
    }

    [Fact]
    public void A_file_that_declares_a_speed_sensor_is_not_read_at_all()
    {
        // The distance is a footpod's, not the GPS's: when it stands still the sensor stopped, and
        // the positions can be pointed at.
        var original = StuckBetween(1_200, 99_999, cadence: null) with { DeclaresSpeedSensor = true };

        Assert.Empty(DeviceDistanceStall.Runs(original, Options));
        Assert.Empty(GpsFreezes.Find(original, Options));
    }

    [Fact]
    public void The_repair_estimates_from_where_the_inspection_says_the_gps_broke()
    {
        // One answer to "where did it break" for both (AD-15, AD-28): the distance stops at 1200 s
        // while the positions go on, and the repair no longer measures what the inspection does
        // not trust.
        var run = SyntheticRun.Create(withGpsFailure: false);
        var original = StuckBetween(1_200, 99_999, cadence: null);

        var broken = Assert.Single(OriginalGps.Read(original, Options).Breaks);
        var result = RepairService.Repair(original, run.ReferenceTrack);

        Assert.Contains(FitFix.Core.Diagnostics.DiagnosticCodes.GpsStallDetected, result.Report.Warnings);
        Assert.Equal(1_200, result.Report.GpsStallAtSeconds!.Value, 2.0);

        var tail = result.Report.Zones[^1];
        Assert.Equal(ZoneKind.Estimated, tail.Kind);
        Assert.Equal(broken.FromSeconds, tail.FromSeconds, 2.0);
        Assert.Equal(original.ElapsedSeconds, tail.ToSeconds, 1e-9);
    }

    [Fact]
    public void The_freezes_are_listed_in_order_and_cover_a_tail_to_its_last_record()
    {
        var original = StuckBetween(1_200, 99_999, cadence: null);

        var span = Assert.Single(GpsFreezes.Find(original, Options));

        Assert.Equal(1_200, span.FromSeconds, 1.0);
        Assert.True(GpsFreezes.Covers([span], original.ElapsedSeconds, original.ElapsedSeconds));
        Assert.False(GpsFreezes.Covers([span], 1_100, original.ElapsedSeconds));
    }

    // --- A field that crawls is as dead as one that is stuck (measured 2026-12-09).

    /// <summary>
    /// The honest run whose distance crept 0.1 m every <paramref name="everySeconds"/> seconds
    /// between two moments instead of standing still, then resumed counting where it had got to.
    /// </summary>
    private static OriginalActivity CrawlingBetween(double fromSeconds, double toSeconds, double everySeconds)
    {
        var original = SyntheticRun.Create(withGpsFailure: false).Original;
        var start = original.Records.First(r => original.SecondsFromStart(r) >= fromSeconds).Distance!.Value;

        return original with
        {
            Records =
            [
                .. original.Records.Select(record =>
                {
                    var seconds = original.SecondsFromStart(record);
                    if (seconds < fromSeconds || seconds >= toSeconds)
                        return record;
                    return record with { Distance = start + 0.1 * Math.Floor((seconds - fromSeconds) / everySeconds) };
                })
            ]
        };
    }

    [Fact]
    public void Twenty_minutes_of_a_distance_that_crawls_is_one_run_and_not_islands_between_runs()
    {
        // A tenth of a metre every 20 s is 0.005 m/s: under the strict rule every half metre ended a run
        // and left a live-looking window before the next one opened.
        var original = CrawlingBetween(300, 1_500, everySeconds: 20);

        var run = Assert.Single(DeviceDistanceStall.Runs(original, Options));

        Assert.Equal(300, run.FromSeconds, 1.0);
        Assert.Equal(1_500, run.ToSeconds, 5.0);
    }

    [Fact]
    public void A_two_minute_stand_whose_distance_drifts_is_not_a_run()
    {
        // The same crawl for 120 s is a runner at a light with a GPS that drifts, and under the
        // strict rule it always was one: the crawl counts only once it has gone on for minutes.
        Assert.Empty(DeviceDistanceStall.Runs(CrawlingBetween(600, 720, everySeconds: 4), Options));
    }

    [Fact]
    public void How_long_a_crawl_must_last_is_read_from_the_options()
    {
        var original = CrawlingBetween(300, 1_500, everySeconds: 20);

        var strictOnly = DeviceDistanceStall.Runs(original, Options with { DeviceDistanceCrawlMinimumSeconds = 99_999 });

        Assert.True(strictOnly.Count > 1, "without the crawl rule each half metre ends a run");
    }

    [Fact]
    public void How_slow_a_crawl_must_be_is_read_from_the_options()
    {
        var original = CrawlingBetween(300, 1_500, everySeconds: 20);

        var slower = DeviceDistanceStall.Runs(original, Options with { DeviceDistanceStallMaxSpeedMetersPerSecond = 0.0001 });

        Assert.True(slower.Count > 1);
    }
}

