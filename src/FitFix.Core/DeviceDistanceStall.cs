namespace FitFix.Core;

/// <summary>
/// Finds the stretches where the device's own distance stopped growing although the athlete was
/// not known to have stopped (Story 6.1). A watch whose GPS dies often keeps recording positions
/// that come and go while its distance field stands still, so the distance is the signal that the
/// measuring broke when the positions alone still look like a run — the real 4 km file whose
/// distance stops at 4793.9 m with 6 minutes to go and whose positions go on wandering.
/// <para>
/// Read like <see cref="GpsStallDetector"/>: a run must last <see cref="AlignmentOptions.StallMinimumSeconds"/>,
/// stands for nothing inside a pause (the file says outright the athlete stopped, AD-7), and is not
/// one when a cadence is recorded and none of it is above zero — that is a runner at a light.
/// Growth is judged by <see cref="AlignmentOptions.DeviceDistanceGrowthMeters"/>, the same number
/// the repair uses to decide a zero power was the device's own arithmetic on a dead GPS.
/// </para>
/// </summary>
public static class DeviceDistanceStall
{
    /// <summary>
    /// The runs, in order, as seconds from the start: from the first record at the stuck distance
    /// to the first record that grows again, or to the end of the activity when none does.
    /// </summary>
    public static IReadOnlyList<(double FromSeconds, double ToSeconds)> Runs(
        OriginalActivity original,
        AlignmentOptions options)
    {
        ArgumentNullException.ThrowIfNull(original);
        ArgumentNullException.ThrowIfNull(options);

        // A distance a footpod measured says nothing about the GPS: when it stands still the
        // sensor stopped, and the positions can be pointed at (OriginalActivity.DeclaresSpeedSensor).
        if (original.DeclaresSpeedSensor)
            return [];

        var measured = original.Records
            .Where(record => record.Distance is not null && !original.IsPaused(record.Timestamp))
            .Select(record => (
                Time: original.SecondsFromStart(record),
                Distance: record.Distance!.Value,
                Segment: original.PauseSegment(record.Timestamp),
                record.Cadence))
            .ToArray();

        var runs = new List<(double, double)>();
        var i = 0;
        while (i < measured.Length)
        {
            // A crawl only counts as a dead field when it goes on for minutes: a stand of two
            // minutes with the GPS drifting a few metres is an athlete who stopped, which the strict
            // rule alone has always read, and the real 5 km original's repair is pinned on it.
            var j = Extend(measured, i, allowCrawl: true, options);
            if (measured[j].Time - measured[i].Time < options.DeviceDistanceCrawlMinimumSeconds)
                j = Extend(measured, i, allowCrawl: false, options);

            var cadencePresent = false;
            var movementEvidence = false;
            for (var r = i + 1; r <= j; r++)
            {
                if (measured[r].Cadence is { } cadence)
                {
                    cadencePresent = true;
                    if (cadence > 0)
                        movementEvidence = true;
                }
            }

            var span = measured[j].Time - measured[i].Time;
            if (span < options.StallMinimumSeconds || (cadencePresent && !movementEvidence))
            {
                i++;
                continue;
            }

            var reachesTheEnd = j == measured.Length - 1;
            runs.Add((
                measured[i].Time,
                reachesTheEnd ? original.ElapsedSeconds : measured[j + 1].Time));
            i = j + 1;
        }

        return runs;
    }

    /// <summary>
    /// Whether the distance crept at less than <see cref="AlignmentOptions.DeviceDistanceStallMaxSpeedMetersPerSecond"/>
    /// over the last <see cref="AlignmentOptions.StallMinimumSeconds"/> up to <paramref name="next"/>,
    /// and the step into it was no movement either. A field that grows half a metre in a minute and
    /// a half is as dead as one that does not grow at all; a step as long as a stride is not a crawl.
    /// </summary>
    private static bool Crawling(
        (double Time, double Distance, int Segment, byte? Cadence)[] measured,
        ref int windowStart,
        int next,
        AlignmentOptions options)
    {
        if (measured[next].Distance - measured[next - 1].Distance >= options.DeviceDistanceGrowthMeters)
            return false;

        while (windowStart < next - 1 && measured[next].Time - measured[windowStart].Time > options.StallMinimumSeconds)
            windowStart++;

        var elapsed = measured[next].Time - measured[windowStart].Time;
        return measured[next].Distance - measured[windowStart].Distance
            < Math.Max(
                options.DeviceDistanceGrowthMeters,
                options.DeviceDistanceStallMaxSpeedMetersPerSecond * elapsed);
    }

    /// <summary>The last record of the run that starts at <paramref name="start"/>.</summary>
    private static int Extend(
        (double Time, double Distance, int Segment, byte? Cadence)[] measured,
        int start,
        bool allowCrawl,
        AlignmentOptions options)
    {
        var j = start;
        var k = start;
        while (j + 1 < measured.Length
               && measured[j + 1].Segment == measured[start].Segment
               && (measured[j + 1].Distance - measured[start].Distance < options.DeviceDistanceGrowthMeters
                   || (allowCrawl && Crawling(measured, ref k, j + 1, options))))
        {
            j++;
        }

        return j;
    }
}
