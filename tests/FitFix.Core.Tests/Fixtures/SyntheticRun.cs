using FitFix.Core;

namespace FitFix.Core.Tests.Fixtures;

/// <summary>
/// Синтетична пробіжка, що повторює реальний кейс (CLAUDE.md): GPS коректний
/// першу частину активності, далі позиція «замерзає», хоча пульс і каденс показують рух.
/// Реальні файли приватні (tests/fixtures/private), тому базові тести — на цій фікстурі.
/// </summary>
public sealed class SyntheticRun
{
    public const double StartLatitude = 50.3333;
    public const double StartLongitude = 30.3833;

    /// <summary>Швидкість спортсмена, м/с (≈5:33/км).</summary>
    public const double SpeedMetersPerSecond = 3.0;

    /// <summary>Тривалість активності, с.</summary>
    public const int DurationSeconds = 2160;

    /// <summary>Момент, коли GPS зависає, с.</summary>
    public const int GpsFailureSeconds = 1300;

    /// <summary>When the athlete stops at the traffic light, s from the start — mid-route.</summary>
    public const int PauseStartSeconds = 900;

    /// <summary>How long the wait lasts, s: the five minutes of FR-5.</summary>
    public const int PauseSeconds = 300;

    /// <summary>Висота Оригіналу на старті, м.</summary>
    public const double OriginalStartAltitude = 182.8;

    /// <summary>Зсув висоти в треку (як у FFF.fit: −400.8 м).</summary>
    public const double TrackAltitudeOffset = -400.8;

    public required IReadOnlyList<TrackPoint> TrackPoints { get; init; }
    public required OriginalActivity Original { get; init; }
    public required double TrueRouteLength { get; init; }

    /// <summary>The options every test of this fixture uses — the run is a run (AD-10).</summary>
    public static AlignmentOptions Options => AlignmentOptions.ForSport(SportKind.Running);

    public ReferenceTrack ReferenceTrack => ReferenceTrack.FromPoints(TrackPoints, Options);

    /// <summary>The 0,0 position a watch emits when it reports a fix it does not have.</summary>
    public static GeoPoint NullIsland => new(0, 0);

    /// <summary>
    /// A point <paramref name="kilometres"/> from the run's start on the given bearing (0° north,
    /// 90° east), so a spike can be placed in any direction rather than always northwards. A
    /// distance that pushes the planar offset past a pole is refused: a latitude outside ±90 is
    /// not a place, and a test that asked for one would be measuring nothing.
    /// </summary>
    public static GeoPoint FarAway(double kilometres, double bearingDegrees)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(kilometres);

        var radians = bearingDegrees * Math.PI / 180.0;
        var point = Offset(
            eastMeters: kilometres * 1000 * Math.Sin(radians),
            northMeters: kilometres * 1000 * Math.Cos(radians));

        if (Math.Abs(point.Latitude) > 90)
            throw new ArgumentOutOfRangeException(
                nameof(kilometres),
                kilometres,
                $"{kilometres:F0} km on bearing {bearingDegrees:F0}° leaves the latitude range.");

        return point;
    }

    /// <summary>
    /// A point offset from the run's start, in metres. Public so a test places a position with
    /// the fixture's own geometry instead of repeating the conversion.
    /// </summary>
    public static GeoPoint Offset(double eastMeters, double northMeters)
    {
        var latitude = StartLatitude + northMeters / Geo.MetersPerDegreeLatitude;
        var longitude = StartLongitude
            + eastMeters / (Geo.MetersPerDegreeLatitude * Math.Cos(StartLatitude * Math.PI / 180.0));
        return new GeoPoint(latitude, longitude);
    }

    /// <summary>
    /// The same run with the position of one record moved somewhere no athlete could have been —
    /// a watch that teleported for a single record (AD-25). Only that record's coordinates
    /// change, so every number the suite pins on the untouched run stays comparable.
    /// </summary>
    public SyntheticRun WithTeleportAt(int recordIndex, GeoPoint destination) =>
        WithTeleportBurst(recordIndex, 1, destination);

    /// <summary>
    /// The same run with <paramref name="records"/> consecutive positions moved to
    /// <paramref name="destination"/> — the burst a watch emits while it is still looking for a
    /// fix, which is the case a single look ahead cannot tell from a real start.
    /// </summary>
    public SyntheticRun WithTeleportBurst(int firstRecordIndex, int records, GeoPoint destination)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(firstRecordIndex);
        ArgumentOutOfRangeException.ThrowIfLessThan(records, 1);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(firstRecordIndex + records, Original.Records.Count);

        var spiked = Original.Records.ToArray();
        for (var index = firstRecordIndex; index < firstRecordIndex + records; index++)
        {
            // A record with no position has nothing to teleport, and a test that asked for one
            // is testing something other than what it believes.
            if (spiked[index].Position is null)
                throw new ArgumentException(
                    $"Record {index} carries no position, so it cannot hold a spike.",
                    nameof(firstRecordIndex));

            spiked[index] = spiked[index] with
            {
                Latitude = destination.Latitude,
                Longitude = destination.Longitude
            };
        }

        return new SyntheticRun
        {
            TrackPoints = TrackPoints,
            TrueRouteLength = TrueRouteLength,
            Original = Original with { Records = spiked }
        };
    }

    /// <summary>
    /// The same run with <paramref name="records"/> consecutive positions carried
    /// <paramref name="kilometres"/> away on <paramref name="bearingDegrees"/> <em>without losing
    /// their shape</em> — the stretch a spoofer draws, a plausible ride in the wrong hemisphere,
    /// which no look at neighbouring positions can tell from a real one. Records without a
    /// position are left alone. Only coordinates change.
    /// </summary>
    public SyntheticRun WithSpoofedIsland(int firstRecordIndex, int records, double kilometres, double bearingDegrees)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(firstRecordIndex);
        ArgumentOutOfRangeException.ThrowIfLessThan(records, 1);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(firstRecordIndex + records, Original.Records.Count);

        var shift = FarAway(kilometres, bearingDegrees);
        var dLatitude = shift.Latitude - StartLatitude;
        var dLongitude = shift.Longitude - StartLongitude;

        var moved = Original.Records.ToArray();
        for (var index = firstRecordIndex; index < firstRecordIndex + records; index++)
        {
            if (moved[index].Position is null)
                continue;

            moved[index] = moved[index] with
            {
                Latitude = moved[index].Latitude + dLatitude,
                Longitude = moved[index].Longitude + dLongitude
            };
        }

        return new SyntheticRun
        {
            TrackPoints = TrackPoints,
            TrueRouteLength = TrueRouteLength,
            Original = Original with { Records = moved }
        };
    }

    /// <summary>
    /// The same run whose device distance stood still until <paramref name="second"/> while the
    /// positions went on describing the run — a watch whose distance field broke and whose GPS did
    /// not (measured 2026-12-09: 4.9 km recorded for a 9.7 km run). The distance resumes counting
    /// from where it stood, so what the watch claims at the end is short by exactly what the stuck
    /// stretch covered.
    /// </summary>
    public SyntheticRun WithDeviceDistanceStuckUntil(int second)
    {
        var start = Original.Records[0].Timestamp;
        var resumeAt = Original.Records
            .First(record => (record.Timestamp - start).TotalSeconds >= second).Distance ?? 0;

        var stuck = Original.Records.Select(record =>
            (record.Timestamp - start).TotalSeconds < second
                ? record with { Distance = 0, Speed = 0 }
                : record with { Distance = record.Distance - resumeAt }).ToArray();

        return new SyntheticRun
        {
            TrackPoints = TrackPoints,
            TrueRouteLength = TrueRouteLength,
            Original = Original with { Records = stuck }
        };
    }

    /// <summary>
    /// The same run with every position replaced by somewhere impossible — a watch that never
    /// found a fix and wrote garbage all the way through. Cleaning takes the lot, so the series is
    /// one that had positions and has none left, which is a different file from one that never
    /// carried a position at all (AD-25). The records, their timestamps and their sensors are the
    /// run's own, so only the coordinates differ from the untouched fixture.
    /// </summary>
    public SyntheticRun WithNothingButGarbage()
    {
        var noise = new Random(3);
        var garbage = Original.Records
            .Select(record =>
            {
                var somewhere = FarAway(500 + noise.NextDouble() * 2_000, noise.NextDouble() * 360);
                return record with { Latitude = somewhere.Latitude, Longitude = somewhere.Longitude };
            });

        return new SyntheticRun
        {
            TrackPoints = TrackPoints,
            TrueRouteLength = TrueRouteLength,
            Original = Original with { Records = [.. garbage] }
        };
    }

    /// <summary>
    /// How many times the loop has to be drawn before the reference track runs past twice what the
    /// run's own time makes plausible (AD-17): the running cap of 7 m/s over
    /// <see cref="DurationSeconds"/> allows 15.1 km, and five laps of the 6.5 km course are
    /// 32.7 km. Four laps would raise the warning too — this is the "twice too long" of the
    /// architecture decision, not the smallest track that trips it.
    /// </summary>
    public const int LoopsPastTwiceThePlausibleDistance = 5;

    /// <summary>
    /// The same run, the same athlete and the same records, with the reference track drawn
    /// <paramref name="times"/> times round the loop — the route editor's extra lap, taken far
    /// enough to be caught (AD-17). The course closes on its own start, so the repetitions join
    /// into one continuous track and the duplicate point at each seam is dropped by the track's
    /// own de-duplication; the length is therefore <paramref name="times"/> times the loop's.
    /// <para>
    /// Only the track changes, so the Original's GPS still describes the first lap and every
    /// anchor the untouched fixture finds is still found here.
    /// </para>
    /// </summary>
    public SyntheticRun WithTrackDrawn(int times)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(times, 2);

        return new SyntheticRun
        {
            TrackPoints = [.. Enumerable.Repeat(TrackPoints, times).SelectMany(points => points)],
            TrueRouteLength = TrueRouteLength * times,
            Original = Original
        };
    }

    /// <summary>
    /// The same run and the same athlete, with the reference track covering only
    /// <c>[<paramref name="fromMeters"/>, <paramref name="toMeters"/>]</c> of the course — the five
    /// broken kilometres out of fifty (AD-27). The points are the course's own, so the fragment is
    /// the same geometry the whole track holds over that stretch and the two repairs can be compared
    /// metre by metre; its cumulative distance starts at nothing, exactly as a file holding only
    /// that stretch would.
    /// <para>
    /// <see cref="TrueRouteLength"/> becomes the fragment's length, since that is what the reference
    /// track is now — the course the athlete ran is <see cref="DurationSeconds"/> ×
    /// <see cref="SpeedMetersPerSecond"/> either way.
    /// </para>
    /// </summary>
    public SyntheticRun WithTrackCovering(double fromMeters, double toMeters)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(fromMeters);
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(toMeters, fromMeters);

        var cumulative = Cumulative([.. TrackPoints.Select(point => point.Position)]);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(toMeters, cumulative[^1]);

        var slice = TrackPoints
            .Where((_, index) => cumulative[index] >= fromMeters && cumulative[index] <= toMeters)
            .ToArray();

        // Two points more than the de-duplication spacing apart are what a track needs at all, and
        // a slice too thin to hold them is a mistake in the test rather than a case to cover.
        if (slice.Length < 2)
            throw new ArgumentOutOfRangeException(
                nameof(toMeters),
                toMeters,
                $"The course holds fewer than 2 points in [{fromMeters:F0}, {toMeters:F0}] m.");

        return new SyntheticRun
        {
            TrackPoints = slice,
            TrueRouteLength = Cumulative([.. slice.Select(point => point.Position)])[^1],
            Original = Original
        };
    }

    /// <summary>
    /// The points of each part of a track of several (Stories 7.1, 7.2): one slice of the course for
    /// each pair of metres, in the order given.
    /// </summary>
    public IReadOnlyList<IReadOnlyList<TrackPoint>> TrackPartPoints(params (double FromMeters, double ToMeters)[] parts)
    {
        var cumulative = Cumulative([.. TrackPoints.Select(point => point.Position)]);

        return
        [
            .. parts.Select(part => (IReadOnlyList<TrackPoint>)TrackPoints
                .Where((_, index) => cumulative[index] >= part.FromMeters && cumulative[index] <= part.ToMeters)
                .ToArray())
        ];
    }

    /// <summary>
    /// A reference track of several parts (Story 7.1): <see cref="TrackPartPoints"/> laid end to end
    /// by <see cref="ReferenceTrack.FromParts"/>.
    /// </summary>
    public ReferenceTrack ReferenceTrackOfParts(params (double FromMeters, double ToMeters)[] parts) =>
        ReferenceTrack.FromParts(TrackPartPoints(parts), Options);

    /// <summary>
    /// The same run and the same records with the reference track moved <paramref name="meters"/>
    /// east — a neighbour's route, or last week's loop drawn a street over. Nothing of the track
    /// but its place changes, so what the repair says about the miss is the only difference from
    /// the untouched fixture.
    /// </summary>
    public SyntheticRun WithTrackShiftedEast(double meters)
    {
        var shifted = TrackPoints
            .Select(point => new TrackPoint(
                new GeoPoint(
                    point.Position.Latitude,
                    point.Position.Longitude
                        + meters / (Geo.MetersPerDegreeLatitude * Math.Cos(point.Position.Latitude * Math.PI / 180.0))),
                point.Altitude))
            .ToArray();

        return new SyntheticRun
        {
            TrackPoints = shifted,
            TrueRouteLength = TrueRouteLength,
            Original = Original
        };
    }

    /// <summary>
    /// The same run with no position written before <paramref name="second"/> — the watch that spends
    /// the first kilometres of a run looking for the sky, and finds it only once the athlete is well
    /// into the route. Everything else about those records, their sensors and their altitude
    /// included, is the run's own, so only the fixes are missing.
    /// </summary>
    public SyntheticRun WithoutFixesBefore(int second) => WithoutFixes(time => time < second);

    /// <summary>
    /// The same run with no position written strictly between <paramref name="fromSecond"/> and
    /// <paramref name="toSecond"/> — one dropout in the middle of an otherwise honest run. The
    /// records at both bounds keep their fixes: that is where the anchors on either side of the gap
    /// are measured, and the gap between them is the dropout exactly.
    /// </summary>
    public SyntheticRun WithoutFixesBetween(int fromSecond, int toSecond)
    {
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(toSecond, fromSecond);

        return WithoutFixes(time => time > fromSecond && time < toSecond);
    }

    private SyntheticRun WithoutFixes(Func<double, bool> blind)
    {
        var records = Original.Records.Select(record =>
            blind(Original.SecondsFromStart(record))
                ? record with { Latitude = null, Longitude = null }
                : record);

        return new SyntheticRun
        {
            TrackPoints = TrackPoints,
            TrueRouteLength = TrueRouteLength,
            Original = Original with { Records = [.. records] }
        };
    }

    /// <summary>
    /// The same run with the athlete's own laps marked: one lap ending at each of
    /// <paramref name="secondsFromStart"/>, and a last lap running to the end of the activity —
    /// so three unequal laps are <c>WithLapsEndingAt(300, 1500)</c>. Only the lap intervals are
    /// added, so every number the suite pins on the unlapped run stays comparable.
    /// </summary>
    public SyntheticRun WithLapsEndingAt(params int[] secondsFromStart)
    {
        ArgumentNullException.ThrowIfNull(secondsFromStart);
        if (secondsFromStart.Length == 0)
            throw new ArgumentException("A lapped run needs at least one lap boundary.", nameof(secondsFromStart));

        var elapsed = Original.ElapsedSeconds;
        var previous = 0;
        foreach (var second in secondsFromStart)
        {
            // Boundaries out of order, or outside the activity, would be testing the partition's
            // repair of a malformed file while claiming to test an ordinary lapped run.
            if (second <= previous || second >= elapsed)
                throw new ArgumentOutOfRangeException(
                    nameof(secondsFromStart),
                    second,
                    $"Lap boundaries must rise through the activity's {elapsed:F0} s.");

            previous = second;
        }

        var start = Original.StartTime;
        var laps = new List<LapInterval>(secondsFromStart.Length + 1);
        var from = start;
        foreach (var second in secondsFromStart)
        {
            laps.Add(new LapInterval(from, start.AddSeconds(second)));
            from = start.AddSeconds(second);
        }

        laps.Add(new LapInterval(from, Original.EndTime));

        return new SyntheticRun
        {
            TrackPoints = TrackPoints,
            TrueRouteLength = TrueRouteLength,
            Original = Original with { Laps = laps }
        };
    }

    /// <summary>
    /// The same run with a heart rate and a cadence of its own in every lap — the athlete working
    /// harder in each one. Without it the fixture cannot tell a per-lap average from the whole
    /// activity's: the unmodified run's heart rate cycles through ten values and its cadence never
    /// changes, so every window averages to the same number. A record on a boundary belongs to the
    /// earlier lap, which is the lap whose sensor window the writer puts it in.
    /// </summary>
    public SyntheticRun WithSensorsPerLap()
    {
        var partition = Original.LapPartition();

        var records = Original.Records.Select(record =>
        {
            var lap = 0;
            while (lap < partition.Count - 1 && record.Timestamp > partition[lap].End)
                lap++;

            return record with
            {
                HeartRate = (byte)(HeartRatePerLap + LapHeartRateStep * lap),
                Cadence = (byte)(CadencePerLap + LapCadenceStep * lap)
            };
        });

        return new SyntheticRun
        {
            TrackPoints = TrackPoints,
            TrueRouteLength = TrueRouteLength,
            Original = Original with { Records = [.. records] }
        };
    }

    /// <summary>
    /// The same run with the heart rate of every paused record dropped to
    /// <see cref="RestingHeartRate"/> — what a watch records while the athlete waits at a light,
    /// and what tells an average over the moving records from an average over all of them. The
    /// unmodified paused run cannot: its heart rate cycles through the same ten values inside the
    /// pause as outside it, so both means round to the very same byte and a test on them would
    /// pass whichever records the average was taken over.
    /// </summary>
    public SyntheticRun WithRestingHeartRateWhilePaused()
    {
        var records = Original.Records.Select(record => Original.IsPaused(record.Timestamp)
            ? record with { HeartRate = RestingHeartRate }
            : record);

        return new SyntheticRun
        {
            TrackPoints = TrackPoints,
            TrueRouteLength = TrueRouteLength,
            Original = Original with { Records = [.. records] }
        };
    }

    /// <summary>The heart rate <see cref="WithRestingHeartRateWhilePaused"/> writes, bpm.</summary>
    public const byte RestingHeartRate = 110;

    /// <summary>Heart rate in the first lap of <see cref="WithSensorsPerLap"/>, and the step per lap.</summary>
    public const int HeartRatePerLap = 140;

    /// <inheritdoc cref="HeartRatePerLap"/>
    public const int LapHeartRateStep = 10;

    /// <summary>Cadence in the first lap of <see cref="WithSensorsPerLap"/>, and the step per lap.</summary>
    public const int CadencePerLap = 80;

    /// <inheritdoc cref="CadencePerLap"/>
    public const int LapCadenceStep = 5;

    /// <summary>
    /// The same run under smart recording: one record every <paramref name="everySeconds"/>
    /// instead of one a second, which is how a watch that writes a point when something changes
    /// records a steady run. The first and last records are always kept, so the span is the dense
    /// run's and a lap boundary between two records is the real thing rather than a fraction of a
    /// second on a 1 Hz series.
    /// </summary>
    public SyntheticRun WithRecordsEvery(int everySeconds)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(everySeconds, 2);

        var all = Original.Records;
        var sparse = new List<ActivityRecord>((all.Count / everySeconds) + 2);
        for (var index = 0; index < all.Count; index += everySeconds)
            sparse.Add(all[index]);

        if (sparse[^1].Timestamp != all[^1].Timestamp)
            sparse.Add(all[^1]);

        return new SyntheticRun
        {
            TrackPoints = TrackPoints,
            TrueRouteLength = TrueRouteLength,
            Original = Original with { Records = sparse }
        };
    }

    /// <summary>
    /// The clock every fixture starts at. One value, so a second means the same thing in all of
    /// them and the two runs below can be compared second by second.
    /// </summary>
    public static DateTime StartTime => new(2026, 11, 19, 15, 30, 0, DateTimeKind.Utc);

    /// <summary>The route and the reference geometry both runs share.</summary>
    private sealed record Course(GeoPoint[] Points, double[] Cumulative, double Length, TrackPoint[] TrackPoints);

    /// <summary>
    /// Builds that geometry: the rectangular loop, its cumulative distances and the track points
    /// with the altitude offset of the real case. Shared, so neither run can drift onto a route
    /// the other does not know — the pinned numbers only mean something while both run this one.
    /// </summary>
    private static Course BuildCourse()
    {
        var points = BuildRectangleLoop(widthMeters: 1500, heightMeters: 1750, stepMeters: 5);
        var cumulative = Cumulative(points);
        var length = cumulative[^1];
        var trackPoints = points
            .Select((point, i) => new TrackPoint(point, OriginalStartAltitude + TrackAltitudeOffset + Hill(cumulative[i], length)))
            .ToArray();

        return new Course(points, cumulative, length, trackPoints);
    }

    /// <summary>The one seeded error source, so the GPS error is the same sequence in both runs.</summary>
    private static GpsError Noise() => new(42);

    /// <summary>What the watch reports for a point on the course: the truth plus its own error.</summary>
    private static GeoPoint Measured(Course course, double travelled, GpsError noise) =>
        noise.Measured(PositionAt(course.Points, course.Cumulative, travelled));

    public static SyntheticRun Create(bool withGpsFailure = true, bool withAnyGps = true)
    {
        var course = BuildCourse();
        var length = course.Length;

        var noise = Noise();
        var records = new List<ActivityRecord>(DurationSeconds + 1);
        var startTime = StartTime;

        GeoPoint? frozenPosition = null;
        double frozenDistance = 0;

        for (var second = 0; second <= DurationSeconds; second++)
        {
            var travelled = Math.Min(second * SpeedMetersPerSecond, length);

            double? latitude = null;
            double? longitude = null;
            double? distance = null;
            double? speed = null;

            if (withAnyGps)
            {
                if (withGpsFailure && second >= GpsFailureSeconds)
                {
                    // GPS завис: позиція і дистанція пристрою стоять на місці.
                    frozenPosition ??= Measured(course, travelled, noise);
                    frozenDistance = frozenDistance == 0 ? travelled : frozenDistance;
                    latitude = frozenPosition.Value.Latitude;
                    longitude = frozenPosition.Value.Longitude;
                    distance = frozenDistance;
                    speed = 0;
                }
                else
                {
                    var measured = Measured(course, travelled, noise);
                    latitude = measured.Latitude;
                    longitude = measured.Longitude;
                    distance = travelled;
                    speed = SpeedMetersPerSecond;
                }
            }

            var inFailure = withGpsFailure && second >= GpsFailureSeconds;

            records.Add(new ActivityRecord
            {
                Timestamp = startTime.AddSeconds(second),
                Latitude = latitude,
                Longitude = longitude,
                Altitude = OriginalStartAltitude + Hill(travelled, length),
                Distance = distance,
                Speed = speed,
                HeartRate = (byte)(150 + second % 10),
                // Пристрій рахував потужність із GPS-швидкості — після збою вона нульова.
                Power = (ushort)(inFailure && withAnyGps ? 0 : 200),
                Cadence = 85,
                Temperature = 4
            });
        }

        return new SyntheticRun
        {
            TrackPoints = course.TrackPoints,
            TrueRouteLength = length,
            Original = new OriginalActivity { Records = records, Sport = SportKind.Running }
        };
    }

    /// <summary>How long each dropout of <see cref="CreateWithGpsReturning"/> lasts, s.</summary>
    public const int GpsDropoutSeconds = 45;

    /// <summary>
    /// When the first and the second dropout of <see cref="CreateWithGpsReturning"/> begin, s from
    /// the start. Far enough apart that three measured stretches separate them. The anchor chain
    /// steps across a dropout of any length, so nothing here depends on how long one is.
    /// </summary>
    public const int FirstGpsDropoutSeconds = 400;

    /// <inheritdoc cref="FirstGpsDropoutSeconds"/>
    public const int SecondGpsDropoutSeconds = 1000;

    /// <summary>
    /// Whether <see cref="CreateWithGpsReturning"/> wrote no position for this second. The ends of
    /// a dropout are fixes: that is where the anchors on either side of the gap are measured, and
    /// the gap between them is <see cref="GpsDropoutSeconds"/> exactly.
    /// </summary>
    public static bool WithoutAFixAt(int second) =>
        (second > FirstGpsDropoutSeconds && second < FirstGpsDropoutSeconds + GpsDropoutSeconds)
        || (second > SecondGpsDropoutSeconds && second < SecondGpsDropoutSeconds + GpsDropoutSeconds);

    /// <summary>
    /// The same route and athlete as <see cref="Create(bool, bool)"/>, with the GPS dropping out
    /// twice and coming back both times: the watch writes records throughout — the sensors, the
    /// clock and its own distance are unbroken — but no position at all inside the two windows
    /// <see cref="WithoutAFixAt"/> describes. The real failure mode, and the one a single
    /// "measured until" cannot describe: the signal returns, and the kilometres after the first
    /// dropout were measured as honestly as the ones before it (FR-8).
    /// </summary>
    /// <remarks>
    /// Nothing freezes here, so <see cref="GpsStallDetector"/> finds no stall: the positions either
    /// side of a dropout are 135 m apart. A stall would discard every anchor after it and the
    /// fixture would have one measured stretch rather than three.
    /// </remarks>
    public static SyntheticRun CreateWithGpsReturning()
    {
        var course = BuildCourse();
        var length = course.Length;

        var noise = Noise();
        var records = new List<ActivityRecord>(DurationSeconds + 1);

        for (var second = 0; second <= DurationSeconds; second++)
        {
            var travelled = Math.Min(second * SpeedMetersPerSecond, length);
            // Drawn every second, dropout or not, so the jitter is the same sequence as the other
            // fixtures' and a position here is the position the honest run reported.
            var measured = Measured(course, travelled, noise);
            var withoutAFix = WithoutAFixAt(second);

            records.Add(new ActivityRecord
            {
                Timestamp = StartTime.AddSeconds(second),
                Latitude = withoutAFix ? null : measured.Latitude,
                Longitude = withoutAFix ? null : measured.Longitude,
                Altitude = OriginalStartAltitude + Hill(travelled, length),
                Distance = travelled,
                Speed = SpeedMetersPerSecond,
                HeartRate = (byte)(150 + second % 10),
                Power = 200,
                Cadence = 85,
                Temperature = 4
            });
        }

        return new SyntheticRun
        {
            TrackPoints = course.TrackPoints,
            TrueRouteLength = length,
            Original = new OriginalActivity { Records = records, Sport = SportKind.Running }
        };
    }

    /// <summary>How long one lap of the course takes the athlete, s.</summary>
    public static int LapSeconds => (int)(Create().TrueRouteLength / SpeedMetersPerSecond);

    /// <summary>
    /// The same course run twice round, with no position written between
    /// <paramref name="blindFromSecond"/> and <paramref name="blindToSecond"/>. Every point of the
    /// route is therefore passed twice, which is what makes it the fixture for the question AD-27
    /// cannot answer by geometry alone: both ends of a fragment match the activity in two places,
    /// and only the failure one of the two spans contains says which pass the athlete needs redrawn.
    /// <para>
    /// The watch's own distance keeps climbing through both laps, so the second lap is not a repeat
    /// of the first to anything reading the file — only its coordinates come round again.
    /// </para>
    /// </summary>
    public static SyntheticRun CreateTwoLaps(int blindFromSecond, int blindToSecond)
    {
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(blindToSecond, blindFromSecond);

        var course = BuildCourse();
        var noise = Noise();
        var seconds = (int)(2 * course.Length / SpeedMetersPerSecond);
        var records = new List<ActivityRecord>(seconds + 1);

        for (var second = 0; second <= seconds; second++)
        {
            var travelled = second * SpeedMetersPerSecond;
            var blind = second > blindFromSecond && second < blindToSecond;
            // Round the loop again: the coordinates repeat, the distance does not.
            var measured = Measured(course, travelled % course.Length, noise);

            records.Add(new ActivityRecord
            {
                Timestamp = StartTime.AddSeconds(second),
                Latitude = blind ? null : measured.Latitude,
                Longitude = blind ? null : measured.Longitude,
                Altitude = OriginalStartAltitude + Hill(travelled % course.Length, course.Length),
                Distance = travelled,
                Speed = SpeedMetersPerSecond,
                HeartRate = (byte)(150 + second % 10),
                Power = 200,
                Cadence = 85,
                Temperature = 4
            });
        }

        return new SyntheticRun
        {
            TrackPoints = course.TrackPoints,
            TrueRouteLength = course.Length,
            Original = new OriginalActivity { Records = records, Sport = SportKind.Running }
        };
    }

    /// <summary>The cyclist's speed of <see cref="CreateRide"/>, m/s — 54 km/h.</summary>
    public const double RideSpeedMetersPerSecond = 15;

    /// <summary>How often the ride's watch writes a record, s.</summary>
    public const int RideSecondsBetweenRecords = 10;

    /// <summary>
    /// The same course ridden rather than run: a record every ten seconds, 150 m apart. Nothing in
    /// it is impossible at the cycling cap of 25 m/s and every step of it is impossible at the
    /// running cap of 7 m/s, so a reader that judged this file by the running profile would throw
    /// its whole route away while one that judged it by its own sport keeps every position. That
    /// is what makes it the fixture for any claim about per-sport thresholds: with a run,
    /// <see cref="AlignmentOptions.ForSport"/> and the defaults are the same numbers.
    /// </summary>
    public static SyntheticRun CreateRide()
    {
        var course = BuildCourse();
        var noise = Noise();
        var records = new List<ActivityRecord>();

        for (var second = 0; second * RideSpeedMetersPerSecond <= course.Length; second += RideSecondsBetweenRecords)
        {
            var travelled = second * RideSpeedMetersPerSecond;
            var measured = Measured(course, travelled, noise);

            records.Add(new ActivityRecord
            {
                Timestamp = StartTime.AddSeconds(second),
                Latitude = measured.Latitude,
                Longitude = measured.Longitude,
                Altitude = OriginalStartAltitude + Hill(travelled, course.Length),
                Distance = travelled,
                Speed = RideSpeedMetersPerSecond,
                HeartRate = (byte)(140 + second % 10),
                Power = 250,
                Cadence = 90,
                Temperature = 4
            });
        }

        return new SyntheticRun
        {
            TrackPoints = course.TrackPoints,
            TrueRouteLength = course.Length,
            Original = new OriginalActivity { Records = records, Sport = SportKind.Cycling }
        };
    }

    /// <summary>
    /// The same route and the same athlete as <see cref="Create(bool, bool)"/>, with the timer stopped for
    /// <paramref name="pauseSeconds"/> at <paramref name="pauseStartSecond"/>: the watch keeps
    /// writing records while the athlete stands still, so the position, the device's own distance
    /// and the cadence stay where they were and the elapsed time grows while the moving time does
    /// not. Moving time is therefore <see cref="DurationSeconds"/> exactly, which is what makes
    /// the distances comparable with the pause-free run's.
    /// </summary>
    /// <remarks>
    /// The GPS never fails here: the only thing to measure is the pause. The immobility of the
    /// standing stretch is not read as a frozen GPS, because <see cref="GpsStallDetector"/> skips
    /// records that fall inside a pause — without that, a traffic-light wait would report
    /// <c>GPS_STALL_DETECTED</c> and drop the whole run after it into the estimated zone.
    /// </remarks>
    public static SyntheticRun CreateWithPause(int pauseStartSecond, int pauseSeconds)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(pauseStartSecond);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(pauseSeconds);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(pauseStartSecond, DurationSeconds);

        var course = BuildCourse();
        var length = course.Length;

        var noise = Noise();
        var startTime = StartTime;
        var elapsedSeconds = DurationSeconds + pauseSeconds;
        var pauseEndSecond = pauseStartSecond + pauseSeconds;

        var records = new List<ActivityRecord>(elapsedSeconds + 1);
        GeoPoint? standingAt = null;
        var standingDistance = 0.0;
        var standingAltitude = 0.0;

        for (var second = 0; second <= elapsedSeconds; second++)
        {
            // Inside the pause nothing moves. The record that opens it and the one that ends it
            // are moving records: that is where the two ends of the pause are measured.
            var paused = second > pauseStartSecond && second < pauseEndSecond;
            if (paused)
            {
                records.Add(new ActivityRecord
                {
                    Timestamp = startTime.AddSeconds(second),
                    Latitude = standingAt!.Value.Latitude,
                    Longitude = standingAt.Value.Longitude,
                    Altitude = standingAltitude,
                    Distance = standingDistance,
                    Speed = 0,
                    HeartRate = (byte)(150 + second % 10),
                    Power = 0,
                    // Standing still: the detector reads a cadence of zero as the real pause it
                    // is rather than as a frozen GPS.
                    Cadence = 0,
                    Temperature = 4
                });
                continue;
            }

            var moving = second <= pauseStartSecond ? second : second - pauseSeconds;
            var travelled = Math.Min(moving * SpeedMetersPerSecond, length);
            var measured = Measured(course, travelled, noise);
            var altitude = OriginalStartAltitude + Hill(travelled, length);

            if (second == pauseStartSecond)
            {
                standingAt = measured;
                standingDistance = travelled;
                standingAltitude = altitude;
            }

            records.Add(new ActivityRecord
            {
                Timestamp = startTime.AddSeconds(second),
                Latitude = measured.Latitude,
                Longitude = measured.Longitude,
                Altitude = altitude,
                Distance = travelled,
                Speed = SpeedMetersPerSecond,
                HeartRate = (byte)(150 + second % 10),
                Power = 200,
                Cadence = 85,
                Temperature = 4
            });
        }

        return new SyntheticRun
        {
            TrackPoints = course.TrackPoints,
            TrueRouteLength = length,
            Original = new OriginalActivity
            {
                Records = records,
                Sport = SportKind.Running,
                Pauses = [new PauseInterval(
                    startTime.AddSeconds(pauseStartSecond),
                    startTime.AddSeconds(pauseEndSecond))]
            }
        };
    }

    /// <summary>Прямокутна петля, дискретизована з заданим кроком.</summary>
    private static GeoPoint[] BuildRectangleLoop(double widthMeters, double heightMeters, double stepMeters)
    {
        var corners = new (double X, double Y)[]
        {
            (0, 0),
            (widthMeters, 0),
            (widthMeters, heightMeters),
            (0, heightMeters),
            (0, 0)
        };

        var points = new List<GeoPoint> { Offset(0, 0) };
        for (var i = 0; i < corners.Length - 1; i++)
        {
            var (x0, y0) = corners[i];
            var (x1, y1) = corners[i + 1];
            var segmentLength = Math.Sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
            var steps = (int)Math.Ceiling(segmentLength / stepMeters);
            for (var s = 1; s <= steps; s++)
            {
                var t = (double)s / steps;
                points.Add(Offset(x0 + t * (x1 - x0), y0 + t * (y1 - y0)));
            }
        }

        return [.. points];
    }

    private static double[] Cumulative(GeoPoint[] points)
    {
        var cumulative = new double[points.Length];
        for (var i = 1; i < points.Length; i++)
            cumulative[i] = cumulative[i - 1] + Geo.Distance(points[i - 1], points[i]);
        return cumulative;
    }

    private static GeoPoint PositionAt(GeoPoint[] points, double[] cumulative, double distance)
    {
        var index = Array.BinarySearch(cumulative, distance);
        if (index < 0)
            index = ~index - 1;
        index = Math.Clamp(index, 0, points.Length - 2);

        var segment = cumulative[index + 1] - cumulative[index];
        var u = segment > 0 ? (distance - cumulative[index]) / segment : 0;
        return new GeoPoint(
            points[index].Latitude + u * (points[index + 1].Latitude - points[index].Latitude),
            points[index].Longitude + u * (points[index + 1].Longitude - points[index].Longitude));
    }

    /// <summary>
    /// The watch's own position error: a bounded drift, not a fresh draw every second. Real GPS
    /// error is a bias that wanders over tens of seconds — the fix sits a metre or two off the
    /// same side of the path for a while — which is what makes a watch's own positions usable as
    /// a distance at all (AD-26).
    /// <para>
    /// Independent noise each second, which this fixture drew until story 1.12, has the same
    /// amplitude and a per-second step of its own size: consecutive fixes of the 3 m/s athlete
    /// then lie 4.4 m apart, and summing them inflates the measured stretch by nearly 40 % — no
    /// watch behaves that way, and AD-26 budgets the inflation at 1–3 %. Under the old model the
    /// repaired distance came from the track alone, so nothing observed the difference.
    /// </para>
    /// The error stays within <see cref="RadiusMeters"/> of the truth either way, so every anchor
    /// tolerance and compatibility threshold the suite pins still means what it meant.
    /// </summary>
    private sealed class GpsError(int seed)
    {
        /// <summary>How far from the truth a fix may wander, m.</summary>
        private const double RadiusMeters = 3;

        /// <summary>How far the error itself may move from one second to the next, m.</summary>
        private const double StepMeters = 0.75;

        private readonly Random random = new(seed);
        private double east;
        private double north;

        /// <summary>The fix the watch writes for a point it is really at.</summary>
        public GeoPoint Measured(GeoPoint truth)
        {
            east = Wander(east);
            north = Wander(north);

            return new GeoPoint(
                truth.Latitude + north / Geo.MetersPerDegreeLatitude,
                truth.Longitude
                    + east / (Geo.MetersPerDegreeLatitude * Math.Cos(truth.Latitude * Math.PI / 180.0)));
        }

        private double Wander(double offset) =>
            Math.Clamp(offset + (random.NextDouble() * 2 - 1) * StepMeters, -RadiusMeters, RadiusMeters);
    }

    /// <summary>Невеликий профіль висоти, щоб перевірити перенесення альтитуди.</summary>
    private static double Hill(double distance, double length) =>
        20 * Math.Sin(Math.PI * distance / Math.Max(1, length));
}
