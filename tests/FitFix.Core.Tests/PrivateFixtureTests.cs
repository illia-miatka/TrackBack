using FitFix.Core;
using FitFix.Core.Diagnostics;
using FitFix.Core.Fit;
using FitFix.Core.Tests.Fixtures;
using FitFix.Core.Tracks;

namespace FitFix.Core.Tests;

/// <summary>
/// Tests over real pairs of files. The files carry GPS traces, so they live in
/// tests/fixtures/private, are outside the repository, and a pair that is absent
/// skips its row silently.
/// </summary>
public class PrivateFixtureTests
{
    /// <summary>
    /// The two pairs Ілля has repaired by hand: the 19.11.2026 case (SM-1, a FIT track from
    /// an online editor) and the 23.11.2026 case (a GPX route drawn after the run), whose
    /// expected length is the one the source tool reported.
    /// </summary>
    /// <param name="expectedRepairedDistance">
    /// The metres this pair repairs to, or 0 where nobody has measured them on this machine. A
    /// window alone is not enough: Story 5.1 moved this pair by 29 m with every zone, anchor and
    /// warning identical, and only a pinned figure makes a change like that announce itself.
    /// </param>
    [Theory]
    [InlineData("Run_4k_Chabany.fit", "FFF.fit", 6537.0, 0.0)]
    [InlineData("Run_5k_Chabany.fit", "Route_6_32km_Kyiv.gpx", 6320.0, 6362.12)]
    public void A_real_pair_is_repaired_to_a_plausible_distance_and_the_original_time(
        string originalName,
        string trackName,
        double expectedTrackLength,
        double expectedRepairedDistance)
    {
        var directory = FindPrivateFixtures();
        var originalPath = Path.Combine(directory, originalName);
        var trackPath = Path.Combine(directory, trackName);

        // xunit 2.9 cannot skip a row at run time -- leave quietly, as CLAUDE.md settles it.
        if (!File.Exists(originalPath) || !File.Exists(trackPath))
            return;

        var original = FitActivityReader.ReadFile(originalPath);
        var track = TrackReader.ReadReferenceTrackFile(trackPath, AlignmentOptions.ForSport(original.Sport));
        var result = RepairService.Repair(original, track);

        Assert.Equal(expectedTrackLength, track.Length, expectedTrackLength * 0.01);
        Assert.Equal(original.ElapsedSeconds, result.Report.ElapsedSeconds, 1.0);

        // Since story 1.12 the distance is a sum and not the track's length (AD-26): a measured
        // stretch is measured along the watch's own positions, so it both gains the metres real
        // GPS jitter adds and loses the metres a drawn polyline spends going the long way round.
        // Either direction is data; 3 % each way is AD-26's budget for it, and past that the
        // positions are the problem rather than the track. Measured on the 23.11.2026 pair: the
        // repaired distance comes in 0.33 % under the chosen length.
        Assert.InRange(
            result.Report.RepairedDistanceMeters,
            result.Report.UsedTrackLengthMeters * 0.97,
            result.Report.UsedTrackLengthMeters * 1.03);

        if (expectedRepairedDistance > 0)
            Assert.Equal(expectedRepairedDistance, result.Report.RepairedDistanceMeters, 0.5);

        // The measured zone has to cover at least half the activity, or the algorithm lost its
        // anchors: both pairs keep the watch's own geometry over most of the run.
        Assert.True(
            result.Report.MeasuredFraction > 0.5,
            $"The measured zone covers only {result.Report.MeasuredFraction:P0}");

        for (var i = 1; i < result.Records.Count; i++)
            Assert.True(result.Records[i].Distance >= result.Records[i - 1].Distance);

        // The file has to read back (SM-2).
        var bytes = FitActivityWriter.WriteToArray(result);
        using var stream = new MemoryStream(bytes);
        var reread = FitActivityReader.Read(stream);
        Assert.Equal(result.Records.Count, reread.Records.Count);
    }

    /// <summary>
    /// Story 8.2: the real 5 km original handed over as a GPX and as a TCX — written the way an
    /// exporter writes them, with no record inside a pause — repairs to the same route as the FIT.
    /// <para>
    /// Measured first (30.11.2026), against the FIT's 6362.12 m and four zones: the TCX gives
    /// 6362.13 m and the same four zones, because it keeps the device's own distance, which is what
    /// shows where this watch's GPS broke (its positions keep coming after it does). The GPX has no
    /// distance, so the positions alone are all the evidence there is: 6324.24 m (0.6 % under) and
    /// seven zones. That is the format's limit and not the reader's, so the GPX row states a window
    /// and no zone count, and the TCX row states the match.
    /// </para>
    /// </summary>
    [Theory]
    [InlineData("tcx", 1.0, true)]
    [InlineData("gpx", 64.0, false)]
    public void The_real_original_in_another_format_repairs_to_the_same_route(
        string format,
        double distanceToleranceMeters,
        bool sameZones)
    {
        var directory = FindPrivateFixtures();
        var originalPath = Path.Combine(directory, "Run_5k_Chabany.fit");
        var trackPath = Path.Combine(directory, "Route_6_32km_Kyiv.gpx");
        if (!File.Exists(originalPath) || !File.Exists(trackPath))
            return;

        var fit = FitActivityReader.ReadFile(originalPath);
        var track = TrackReader.ReadReferenceTrackFile(trackPath, AlignmentOptions.ForSport(fit.Sport));
        var asFit = RepairService.Repair(fit, track);

        var text = format == "gpx" ? ActivityExport.ToGpx(fit) : ActivityExport.ToTcx(fit);
        var other = FitFix.Core.Activities.ActivityReader.Read(
            new MemoryStream(System.Text.Encoding.UTF8.GetBytes(text)));
        var asOther = RepairService.Repair(other, track);

        Assert.Equal(
            asFit.Report.RepairedDistanceMeters, asOther.Report.RepairedDistanceMeters, distanceToleranceMeters);
        Assert.Equal(asFit.Report.ElapsedSeconds, asOther.Report.ElapsedSeconds, 1.0);
        if (sameZones)
            Assert.Equal(asFit.Report.Zones.Count, asOther.Report.Zones.Count);
    }

    /// <summary>
    /// Story 1.10: a real watch's file states its device and its offset of local time, and the
    /// repaired file states the same two things back.
    /// </summary>
    [Theory]
    [InlineData("Run_4k_Chabany.fit", "FFF.fit")]
    [InlineData("Run_5k_Chabany.fit", "Route_6_32km_Kyiv.gpx")]
    public void A_real_original_hands_its_device_and_its_local_time_to_the_repaired_file(
        string originalName,
        string trackName)
    {
        var directory = FindPrivateFixtures();
        var originalPath = Path.Combine(directory, originalName);
        var trackPath = Path.Combine(directory, trackName);
        if (!File.Exists(originalPath) || !File.Exists(trackPath))
            return;

        var original = FitActivityReader.ReadFile(originalPath);
        var track = TrackReader.ReadReferenceTrackFile(trackPath, AlignmentOptions.ForSport(original.Sport));
        var repaired = FitActivityWriter.WriteToArray(RepairService.Repair(original, track));

        var identity = FitMessageInspector.InspectIdentity(repaired);

        // Measured on the real 5 km original, 2026-12-01: the "Sauce for Strava" export states
        // neither a device (its file_id is manufacturer 0, product 0, no serial number) nor an offset
        // of local time (its activity message has no local_timestamp). So what the repaired file can
        // hand over is exactly what the original had: nothing, which is the development identity and
        // a zero offset. A watch's own file does state both, and the synthetic tests cover that.
        var expected = original.Device ?? new DeviceIdentity((ushort)Dynastream.Fit.Manufacturer.Development, 0, 0x12345678);
        Assert.Equal(expected.Manufacturer, identity.Manufacturer);
        Assert.Equal(expected.Product, identity.Product);
        Assert.Equal(expected.SerialNumber, identity.SerialNumber);
        Assert.Equal(original.UtcOffsetSeconds, (int)identity.LocalOffsetSeconds!.Value);
    }

    /// <summary>
    /// Measured 2026-12-09 on a real run whose first 27 minutes the watch recorded with a distance
    /// field that crawled at 0.005 m/s while the positions went on describing the run (4.9 km
    /// recorded for 9.7), with a three-minute unmarked stop in the middle of the second half. Four
    /// things went wrong at once: the stop read as a freeze to the end of the file, the crawl broke
    /// into three stretches, a 5.7 km route was taken for the whole run because the watch claimed
    /// 4.9 km, and a whole route found nothing to attach to. The run is 56 minutes and about
    /// 9.7 km whichever of the two routes is offered.
    /// </summary>
    [Theory]
    [InlineData("Route_start_5_7km.gpx", true)]
    [InlineData("Route_full_9_7km.gpx", false)]
    public void A_real_run_with_a_dead_distance_field_is_repaired_from_either_route(string trackName, bool fragment)
    {
        var directory = FindPrivateFixtures();
        var originalPath = Path.Combine(directory, "Run_10k_Chabany_broken_start.fit");
        var trackPath = Path.Combine(directory, trackName);
        if (!File.Exists(originalPath) || !File.Exists(trackPath))
            return;

        var original = FitActivityReader.ReadFile(originalPath);
        var options = AlignmentOptions.ForSport(original.Sport);

        // One broken stretch from the first second, and trusted positions after it: not a freeze
        // that runs to the end.
        var reading = OriginalGps.Read(original, options);
        var broken = Assert.Single(reading.Breaks);
        Assert.Equal(0, broken.FromSeconds, 1);
        Assert.InRange(broken.ToSeconds, 1_500, 1_800);
        Assert.True(reading.TrustedPositions.Count(position => position is not null) > 1_500);

        var track = TrackReader.ReadReferenceTrackFile(trackPath, options);
        var result = RepairService.Repair(original, track);

        Assert.Equal(fragment, result.Report.Warnings.Contains(DiagnosticCodes.TrackIsAFragment));
        Assert.DoesNotContain(DiagnosticCodes.TrackFarFromOriginal, result.Report.Warnings);
        Assert.DoesNotContain(DiagnosticCodes.FewAnchors, result.Report.Warnings);
        Assert.InRange(result.Report.RepairedDistanceMeters, 9_400, 9_900);
    }

    /// <summary>
    /// Measured 2026-12-01 on two real cycling originals: a spoofer carried the watch to Lima for
    /// dozens of minutes and back, and the positions there moved like a ride, so the vote kept them
    /// as the route (1 070 of 1 338 positions on the afternoon ride were Kyiv, the rest not).
    /// Nothing outside the Kyiv region may survive cleaning, and what is left is the ride either
    /// side of the island with one honest gap between.
    /// </summary>
    [Theory]
    [InlineData("Afternoon_Ride.fit")]
    [InlineData("Morning_Ride.fit")]
    public void A_real_original_carried_to_another_hemisphere_and_back_keeps_only_the_ride(string name)
    {
        var path = Path.Combine(FindPrivateFixtures(), name);
        if (!File.Exists(path))
            return;

        var original = FitActivityReader.ReadFile(path);
        var cleaned = GpsCleaner.Clean(original, AlignmentOptions.ForSport(original.Sport));

        var positions = cleaned.Activity.Records.Where(record => record.Position is not null).ToList();
        Assert.NotEmpty(positions);
        // Kyiv and its surroundings, in degrees: a ride from the 2026 files stays inside a box this
        // size, and Lima is 77° west and 62° south of it.
        Assert.All(positions, record =>
        {
            Assert.InRange(record.Latitude!.Value, 49, 52);
            Assert.InRange(record.Longitude!.Value, 29, 32);
        });
    }

    /// <summary>
    /// Story 6.1: the real 5 km original has positions that keep coming after its GPS broke, so
    /// the positions alone name no break; its own distance, stuck at 4793.9 m from about 1697 s,
    /// is what does — and the break is one froze stretch from there to the end, with no trusted
    /// position inside it.
    /// </summary>
    [Fact]
    public void The_real_original_breaks_where_its_own_distance_stops()
    {
        var originalPath = Path.Combine(FindPrivateFixtures(), "Run_5k_Chabany.fit");
        if (!File.Exists(originalPath))
            return;

        var original = FitActivityReader.ReadFile(originalPath);
        var reading = OriginalGps.Read(original, AlignmentOptions.ForSport(original.Sport));

        var broken = Assert.Single(reading.Breaks);
        Assert.Equal(GpsBreakKind.Froze, broken.Kind);
        Assert.InRange(broken.FromSeconds, 1_600, 1_700);
        Assert.Equal(original.ElapsedSeconds, broken.ToSeconds, 1e-9);

        for (var i = 0; i < reading.TrustedPositions.Count; i++)
        {
            if (original.SecondsFromStart(original.Records[i]) >= broken.FromSeconds + 5)
                Assert.Null(reading.TrustedPositions[i]);
        }

        // And the repair of the same original, over the whole route, says the same: its last zone is
        // estimated from there to the end, with no measured second inside it (AD-15, AD-28).
        var routePath = Path.Combine(FindPrivateFixtures(), "Route_6_32km_Kyiv.gpx");
        if (!File.Exists(routePath))
            return;

        var options = AlignmentOptions.ForSport(original.Sport);
        var result = RepairService.Repair(original, TrackReader.ReadReferenceTrackFile(routePath, options));
        var tail = result.Report.Zones[^1];
        Assert.Equal(ZoneKind.Estimated, tail.Kind);
        Assert.Equal(broken.FromSeconds, tail.FromSeconds, 30.0);
        Assert.Equal(original.ElapsedSeconds, tail.ToSeconds, 1e-9);
    }

    /// <summary>
    /// Story 5.1 on the real pair, with the reference track cut down to a stretch of itself (AD-27).
    /// The cut is made here rather than kept as a file of its own: the route carries Ілля's own GPS
    /// and nothing of it may enter the repository, and slicing the private route by its own
    /// cumulative distance is the same fragment either way.
    /// <para>
    /// The two rows are the two shapes the real activity offers. Route metres 4905–6139 are the
    /// stretch the watch lost — its own distance stops at 4793.9 m around 1697 s and its positions
    /// come and go from 1699 s to the finish — so the fragment attaches across the failure. Route
    /// metres 2505–3482 are a stretch nothing was wrong with, run between about 828 s and 1122 s:
    /// the fragment attaches there, because that is where that geometry is, and redraws a stretch
    /// the watch had already measured. Neither pair may be read as covering the other's stretch.
    /// </para>
    /// </summary>
    [Theory]
    [InlineData(4_905.0, 6_139.0, 1_612.0, 2_066.0, true)]
    [InlineData(2_505.0, 3_482.0, 828.0, 1_122.0, false)]
    public void A_fragment_of_a_real_route_repairs_its_own_stretch_and_leaves_the_rest_alone(
        double fromMetres,
        double toMetres,
        double expectedSpanFrom,
        double expectedSpanTo,
        bool reachesTheEnd)
    {
        var directory = FindPrivateFixtures();
        var originalPath = Path.Combine(directory, "Run_5k_Chabany.fit");
        var routePath = Path.Combine(directory, "Route_6_32km_Kyiv.gpx");

        if (!File.Exists(originalPath) || !File.Exists(routePath))
            return;

        var original = FitActivityReader.ReadFile(originalPath);
        var options = AlignmentOptions.ForSport(original.Sport);
        var route = TrackReader.ReadReferenceTrackFile(routePath, options);
        var fragment = Slice(route, fromMetres, toMetres, options);

        var whole = RepairService.Repair(original, route);
        var result = RepairService.Repair(original, fragment);

        // The stretch the fragment is laid over is the stretch it is a drawing of.
        var reach = result.Alignment.Reach;
        Assert.Equal(expectedSpanFrom, reach.FromSeconds, 15.0);
        Assert.Equal(expectedSpanTo, reach.ToSeconds, 15.0);
        Assert.False(reach.OpensAtTrackStart);
        Assert.Equal(reachesTheEnd, reach.ClosesAtTrackEnd);

        // The watch's own, the redrawn stretch, and the watch's own again (AD-26) — unless the
        // stretch is the last the GPS could vouch for: the real watch's positions after about
        // 1667 s are not evidence (GpsFreezes), so no true position survives after the break and
        // the activity's own finish is where the fragment ends.
        var zones = result.Report.Zones;
        Assert.Equal(reachesTheEnd ? 2 : 3, zones.Count);
        Assert.Equal(ZoneKind.Measured, zones[0].Kind);
        Assert.Equal(ZoneKind.Estimated, zones[1].Kind);
        if (!reachesTheEnd)
            Assert.Equal(ZoneKind.Measured, zones[2].Kind);
        Assert.Equal(reach.FromSeconds, zones[1].FromSeconds, 0.001);
        Assert.Equal(reach.ToSeconds, zones[1].ToSeconds, 0.001);

        // Outside the span the repair is the athlete's own file: its coordinates to the millimetre,
        // and the same numbers the whole route produces wherever that repair also kept them rather
        // than interpolating a dropout of its own.
        var start = result.Records[0].Timestamp;
        var own = 0;
        var against = 0;

        for (var index = 0; index < result.Records.Count; index++)
        {
            var seconds = (result.Records[index].Timestamp - start).TotalSeconds;
            if (seconds >= reach.FromSeconds && seconds <= reach.ToSeconds)
                continue;

            if (result.CleanedOriginal.Records[index].Position is not { } position)
                continue;

            // The watch's own, and nothing drawn from any track.
            Assert.Equal(position.Latitude, result.Records[index].Latitude, 1e-12);
            Assert.Equal(position.Longitude, result.Records[index].Longitude, 1e-12);
            own++;

            if (KindAt(whole, seconds) != ZoneKind.Measured)
                continue;

            Assert.Equal(whole.Records[index].Latitude, result.Records[index].Latitude, 1e-12);
            Assert.Equal(whole.Records[index].Longitude, result.Records[index].Longitude, 1e-12);
            against++;
        }

        Assert.True(own > 500, $"only {own} of the watch's own positions lie outside the span");
        Assert.True(against > 500, $"only {against} records were compared with the whole route's");

        // And the metres: the fragment's own length across the span, the watch's own either side,
        // so the total is the sum of the two sources and nothing was invented (AD-26).
        Assert.Equal(
            fragment.Length,
            DistanceAt(result, reach.ToSeconds) - DistanceAt(result, reach.FromSeconds),
            2.0);
        Assert.Equal(
            DistanceAt(result, reach.FromSeconds)
                + fragment.Length
                + (result.Records[^1].Distance - DistanceAt(result, reach.ToSeconds)),
            result.Report.RepairedDistanceMeters,
            2.0);

        // A repaired run has to stay a run: monotone, and with its own time (AD-8).
        Assert.Equal(original.ElapsedSeconds, result.Report.ElapsedSeconds, 1.0);
        for (var index = 1; index < result.Records.Count; index++)
            Assert.True(
                result.Records[index].Distance >= result.Records[index - 1].Distance,
                $"distance fell at record {index}");
    }

    /// <summary>The stretch of <paramref name="route"/> between two of its own cumulative distances.</summary>
    private static ReferenceTrack Slice(
        ReferenceTrack route,
        double fromMetres,
        double toMetres,
        AlignmentOptions options)
    {
        var points = route.Points
            .Select((point, index) => (Point: point, Metre: route.Cumulative[index]))
            .Where(pair => pair.Metre >= fromMetres && pair.Metre <= toMetres)
            .Select(pair => new TrackPoint(pair.Point, null))
            .ToArray();

        return ReferenceTrack.FromPoints(points, options);
    }

    /// <summary>Which kind of zone a second of a repair fell in, by the repair's own report.</summary>
    private static ZoneKind KindAt(RepairResult result, double seconds)
    {
        foreach (var zone in result.Report.Zones)
        {
            if (seconds <= zone.ToSeconds)
                return zone.Kind;
        }

        return result.Report.Zones[^1].Kind;
    }

    /// <summary>The repaired distance at a second of the activity.</summary>
    private static double DistanceAt(RepairResult result, double seconds) =>
        result.Records
            .Last(record => (record.Timestamp - result.Records[0].Timestamp).TotalSeconds <= seconds)
            .Distance;

    private static string FindPrivateFixtures()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null)
        {
            var candidate = Path.Combine(directory.FullName, "tests", "fixtures", "private");
            if (Directory.Exists(candidate))
                return candidate;
            directory = directory.Parent;
        }

        return Path.Combine(AppContext.BaseDirectory, "fixtures", "private");
    }
}
