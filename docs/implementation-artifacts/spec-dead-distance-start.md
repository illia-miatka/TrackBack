---
title: 'A run whose distance field died at the start (stop vs freeze, crawl, fragment, whole route)'
type: 'bugfix'
created: '2026-12-09'
status: 'done'
route: 'oneshot'
---

## Intent

Ілля's report of 2026-12-09: a run with a broken start (about the first five kilometres). The first attempt, with the broken stretch's route (`only start.gpx`), answered that the start and the track do not match; the second, with the full route, did the same and said the start differed by 0.01 km; and the drawing map made no sense.

## Measured

The watch's *positions* were right nearly the whole run (within 40 m of the full 9.7 km route except one bend); its *distance field* crawled at 0.005 m/s for the first 27 minutes (4.9 km recorded for 9.7), and there was an unmarked three-minute stop at 446 s (no cadence, no pause events). Four defects stacked:

1. `GpsStallDetector` read the stop as a freeze that runs to the end of the file, so everything after it was untrusted and no anchor existed.
2. `DeviceDistanceStall` required less than half a metre of growth, so a crawl broke into three runs with 240 s islands between them; the entry map offered three stretches to draw.
3. A 5.7 km route was taken for the *whole* run because the watch claimed 4.9 km (AD-27 judges against the watch's own claim).
4. The whole route could not attach: the first believed fix lay 5 km down it, and the seeded start accepts only a fix within 200 m.

## What changed

- `GpsStallDetector`: a stationary spell the positions leave at a step within the speed cap is a stop, not a freeze; a jump out of it still is one.
- `DeviceDistanceStall`: a crawl under `DeviceDistanceStallMaxSpeedMetersPerSecond` (0.3) lasting `DeviceDistanceCrawlMinimumSeconds` (300) is a dead field; shorter drifts keep the strict rule, which the validated 23.11 repair is pinned on. Without the minimum the first draft moved that repair.
- `Aligner.AttachingFragment`: the watch's claim is supplemented by the geodesic of the positions inside stuck stretches; a route that is a fragment only by the supplement and attaches nowhere falls back to the whole-route mechanism.
- `Aligner.LongestChain`: the seed link is not limited to 200 m when the activity opens inside a frozen stretch.
- Options (AD-10): `DeviceDistanceStallMaxSpeedMetersPerSecond`, `DeviceDistanceCrawlMinimumSeconds`, each with a test that reads it.
- Spine: AD-27 and AD-28 amended.

## Result on the real run

Inspection: one broken stretch 0:00–26:52 and 2 000+ trusted positions after it (was: 13 trusted positions and a freeze to the end). `only start.gpx`: fragment 0:00–32:43, 4.93 → 9.64 km, 42 % measured. `full route`: 4.93 → 9.66 km, 51 % measured, no warnings about the start. Pinned by a private-fixture test (skipped when the files are missing). Mutation-checked: stop rule, crawl rule, supplement, seed relaxation each fail a test.

## Follow-up: drawing from the first second (same day)

A broken stretch that begins with the activity has no trusted position before it, so the web used to refuse it and send the athlete to a route file (`uk.nothingToDraw.noStart`). Now `StretchEnds.start` is optional: such a stretch is offered with a finish end only, and the drawn line opens on the first point placed; the core already attaches a fragment at the activity's start (AD-27). Checked end to end on the real run: three points drawn → 0:00–26:52 repainted from the drawing (3.66 km), the rest left as recorded. A file with no trusted position at all says so (`uk.nothingToDraw.noneTrusted`, renamed from `noStart`). The result page's redraw (`drawableStretches`) is unchanged: it still needs a measured zone before the estimate.

## Not done

A real unmarked stop on a watch without cadence is still reported as a broken stretch.
