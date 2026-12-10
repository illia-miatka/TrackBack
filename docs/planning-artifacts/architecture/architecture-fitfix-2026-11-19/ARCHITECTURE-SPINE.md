---
name: 'TrackBack'
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: 'functional core / imperative shell — a pure core and a thin shell'
scope: 'The core that repairs activities, the HTTP API, the SPA and packaging. MVP: FR-1…FR-12. Strava (FR-13…FR-15) is out of scope.'
status: final
created: '2026-11-19'
updated: '2026-11-30'
binds: [FR-1, FR-2, FR-3, FR-4, FR-5, FR-6, FR-7, FR-8, FR-9, FR-10, FR-11, FR-12, SM-1, SM-2, SM-3, SM-C1]
sources:
  - ../../prds/prd-fitfix-2026-11-19/prd.md
  - ../../ux-designs/ux-fitfix-2026-11-19/DESIGN.md
  - ../../ux-designs/ux-fitfix-2026-11-19/EXPERIENCE.md
  - ../../../spikes/spike-dotnet-fit-sdk-2026-11-19.md
companions: []
---

# Architecture Spine — TrackBack

> Written as FitFix on 2026-11-19; the product is TrackBack since 2026-11-30. The projects, namespaces and the `FITFIX_*` variables keep their `FitFix` names.

## Design Paradigm

**Functional core / imperative shell.** Repairing an activity is a deterministic function: the same inputs give the same output, with no hidden state, no network, and no time as an implicit input. Everything that depends on the environment (HTTP, arguments, logs, configuration) lives in the shell.

| Layer | Project / folder | Role |
| --- | --- | --- |
| Core | `src/FitFix.Core` | Geometry, Alignment, Repair, Summaries. No state between calls. |
| Core edge | `src/FitFix.Core/Fit`, `src/FitFix.Core/Tracks` | Format parsers and the FIT writer. They map external formats into core models. A file is opened only through an explicit `*File(path)` call; no searching, no cache, no temporary files. |
| HTTP shell | `src/FitFix.Api` | Endpoints, contract DTOs, limits, `ProblemDetails`, static files, logs. |
| CLI shell | `src/FitFix.Cli` | `fitfix repair` (FR-12). |
| Client | `web/` | The SPA: the three states of the page, the map, the charts, i18n, thinning for rendering. |

Ports and DI for everything are deliberately not introduced: one use case, one developer. Extensibility comes not from an interface but from the core accepting a **model**, not bytes (AD-2).

## Invariants & Rules

```mermaid
graph LR
    web["web/ (SPA)"] -->|HTTP /api| Api["FitFix.Api"]
    Api -->|"DTO ← models"| Core["FitFix.Core"]
    Cli["FitFix.Cli"] --> Core
    Core --> Nothing["(nothing)"]
    Core -.->|forbidden| Api
```

### AD-1 — The core knows nothing about the shell `[ADOPTED]`

- **Binds:** `FitFix.Core`, all epics
- **Prevents:** web types leaking into the algorithm; the CLI and the tests becoming impossible without an HTTP context
- **Rule:** `FitFix.Core` does not reference ASP.NET Core and does not mention `HttpContext`, `IFormFile`, or the shell's config or logger. The direction of dependencies: `Api → Core`, `Cli → Core`, `Core →` nothing. Working with a file is allowed only as a `*File(path)` helper over the `Stream` overload; the core does not read environment variables, does not write temporary files and does not log.

### AD-2 — Any data source becomes a core model

- **Binds:** FR-1, FR-2, the future Strava epic
- **Prevents:** a second way of building an activity (for example from Strava Streams) appearing in the shell and diverging from the file one
- **Rule:** every source is mapped into `OriginalActivity` or `ReferenceTrack` **inside** `FitFix.Core`. `RepairService` accepts only these models and never accepts bytes, streams or shell DTOs.

### AD-3 — Stateless, no exceptions

- **Binds:** FR-1, FR-2, FR-11, packaging
- **Prevents:** temporary storage between `/api/inspect` and `/api/repair` — the most obvious "optimisation", which quietly breaks the promise not to store files
- **Rule:** the server does not write uploaded files to disk and does not hold them between requests. Every request is self-sufficient; the client sends the same files again. No sessions, no server-side result cache, no queues. The container works with a read-only file system.

### AD-4 — The contract returns codes, not texts

- **Binds:** FR-10, all API errors
- **Prevents:** Ukrainian strings living in two places, making an English version impossible
- **Rule:** the API returns stable `SCREAMING_SNAKE` codes and, where needed, numeric parameters. Human strings exist only in `web/src/i18n/uk.ts`; a dictionary key equals a code one to one. `ProblemDetails.detail` never contains the text of an exception.

### AD-5 — Preview series are indexed by the Original's record

- **Binds:** FR-7, FR-8, FR-9
- **Prevents:** the server thinning one series and not another, so that hovering the chart shows the wrong point on the map
- **Rule:** all series in the response have the same length `N` = the number of record entries of the Original. Index `i` always means the `i`-th record. Missing values are `null`, not a missing element. The server does **not** thin.

### AD-6 — The contract uses SI units; formatting only in the UI

- **Binds:** API, `web/`
- **Prevents:** kilometres in one field and metres in another; a pace as a string that cannot be computed with
- **Rule:** metres, seconds, metres per second, degrees Celsius, time in UTC ISO-8601. A pace as `min:sec/km`, `h:min:sec` and local time appear only in the rendered UI.

### AD-7 — Pauses are intervals

- **Binds:** FR-5, FR-6
- **Prevents:** two competing models of pauses (intervals against a flag on a record) that give different distances
- **Rule:** `OriginalActivity` carries `Pauses` — a list of `(Start, End)` read from the FIT `event` messages. The types `stop`, `stop_all`, `stop_disable` and `stop_disable_all` open a pause (the last two are what a watch writes when a person presses stop) and `start` closes it; a `stop` after which records keep arriving lasts to the last record, and a `stop` at the last record is the end of the activity. The intervals are ordered and merged once, in the model, and the same list is read by smoothing and by the freeze detector.
- **Rule:** Distance is distributed over **moving** time: every instant is converted to seconds of movement, so inside a pause the measure does not advance and interpolation keeps the distance flat by itself (story 1.5). There is no "was moving" flag on a record anywhere. A record covered by a pause has speed zero — dividing by moving time at the edge of a pause gives not a smeared but an **inflated** speed (measured: 3.865 m/s on a 3 m/s run).
- **Rule:** The GPS freeze detector reads the series as it arrived, not cleaned and not "moving": a zeroed garbage position is not evidence of standing still, and a pause during which the watch keeps writing points is not a frozen GPS (measured: an invented freeze of 195 s and a false `GPS_STALL_DETECTED` on a 5-minute pause). Alignment does **not** yet exclude Anchors inside an interval — that stays with the rework of the anchor chain, together with clipping smoothing at the Anchor boundaries (AD-21).

### AD-8 — Distance monotonicity is an invariant, not a consequence

- **Binds:** FR-5, FR-6, SM-1
- **Prevents:** a new heuristic or smoothing producing a local decrease of distance, so that Strava computes segments with a negative pace
- **Rule:** the "time → distance" function is monotonically non-decreasing over the whole activity and ends exactly at the chosen track length (AD-17) — `UsedTrackLength` or the full one, depending on the user's confirmation. Every change of the algorithm passes the monotonicity test; a violation is a defect, not a compromise of accuracy.

### AD-9 — No geodata in logs

- **Binds:** all components
- **Prevents:** users' GPS traces ending up in logs, which nobody cleans
- **Rule:** never log coordinates, file contents or the names of uploaded files. Allowed: processing time, input size, number of records and points, the sport, warning codes.

### AD-10 — The algorithm's thresholds are data, not constants in code

- **Binds:** FR-4, FR-5, FR-12, SM-C1
- **Prevents:** magic numbers spreading over methods; the CLI and the API taking different values and giving different distances on the same files
- **Rule:** **every** numeric threshold that affects the result lives in `AlignmentOptions` — including the minimum de-duplication distance of the track, the window of the device-distance check, the speed-estimation window and the minimum number of Anchors. There are no default parameters in the core's public signatures: a call passes `AlignmentOptions` explicitly. Sport-dependent thresholds are in `AlignmentOptions.ForSport`. There are no hard thresholds by the activity's absolute time. Widening the Anchor threshold for "better numbers" is directly forbidden (SM-C1).

### AD-11 — Processing is synchronous within the request

- **Binds:** SM-3, `FitFix.Api`
- **Prevents:** a queue, a worker or a background task, which inevitably bring state and break AD-3
- **Rule:** `/api/repair` processes a request synchronously within the SM-3 budget (3 s for a two-hour activity). If the budget stops being met, that is a new AD with an explicit decision, not a quietly added worker.

### AD-12 — One image, one origin

- **Binds:** packaging, `web/`, `FitFix.Api`
- **Prevents:** two deployments, CORS configuration, a divergence of paths between dev and prod
- **Rule:** `FitFix.Api` serves the built SPA static files and `/api/*` from one origin; unknown paths return `index.html`. In dev, Vite proxies `/api` to the backend. CORS is not configured.

### AD-13 — The shell checks the entry limits, the core decides the format

- **Binds:** FR-1, FR-2, FR-3
- **Prevents:** the size check being smeared between the shell and the core; or, on the contrary, the shell rejecting a valid GPX because of `Content-Type: application/octet-stream`
- **Rule:** the shell checks **only the size** (`FITFIX_MAX_UPLOAD_BYTES`, 20 MB by default) and the number of parts of the request. `Content-Type` and the file extension do not affect the decision to accept nothing — the format is decided by the core from the content. The semantics are checked by the core, which throws domain exceptions with a code (AD-18).

> **AD-13, extended (2026-11-30, Story 8.2):** the original may be a FIT, a GPX or a TCX, decided from the bytes by `FileFormat.Detect` — the one detector the reference track uses too — and read through `ActivityReader`, the one composition every caller (inspection, repair, CLI) goes through (AD-15). An original in no known format is `ACTIVITY_FORMAT_UNKNOWN`; a GPX or TCX whose points carry no time is `ACTIVITY_HAS_NO_TIME` (a route, not an activity); one with no points is `ACTIVITY_HAS_NO_RECORDS`. A GPX or TCX has no timer events, so a pause is where the exporter started a new `trkseg` / a new `Track` inside one `Lap`, and no threshold stands behind it (AD-10). A GPX carries no device distance; a TCX does, and is read like a FIT's.

### AD-14 — The API contract is written by hand

- **Binds:** FR-7…FR-11, `FitFix.Api`, `web/`
- **Prevents:** two implementers serialising differently: one returns the domain `RepairReport` as it is (dragging a derived pace into the contract and violating AD-6), another writes DTOs in the shape of UI cards — and `report.metrics` turns out to be `undefined` on the client
- **Rule:** all response bodies are hand-written `record` DTOs in `FitFix.Api/Contracts`. The core's domain types are **never** serialised. There are no derived values (pace, shares, deltas) in the contract — the UI computes them from the base quantities. Enums travel as strings, not numbers. A DTO has one contract test on its shape.

### AD-15 — `/api/inspect` knows the file's role

- **Binds:** FR-1, FR-2, EXPERIENCE.md (Dropzone)
- **Prevents:** a FIT being valid both as an Original and as a track; without a role the server guesses, and two Dropzone stories expect different fields under one path
- **Rule:** `/api/inspect` accepts a mandatory `role` (`original` | `track`) and returns a discriminated response with a `role` field. All the numbers in it are computed through the **same** core models as in `/api/repair` (the track through `ReferenceTrack` with the same de-duplication), so that a Dropzone and the hero card do not show different distances.

### AD-16 — An activity's aggregates have one owner

- **Binds:** FR-6, FR-7, SM-2
- **Prevents:** the FIT writer computing the average heart rate one way and the preview epic another; the user sees 154 in TrackBack and 152 in Strava, and trust in the preview disappears
- **Rule:** all totals (distance, time, averages and maxima of heart rate, power, cadence, speed, elevation gain, `total_timer_time`, laps) are computed by the **core** in `ActivitySummary`. `FitActivityWriter` and the DTOs only transcribe ready values and contain no arithmetic. A test compares the values in the `session` message of the written file with the report.

### AD-17 — The used length of the track

- **Binds:** FR-3, FR-5, FR-6, PRD Non-Goals
- **Prevents:** a track with an extra lap drawn on it giving 7.7 km instead of 6.5 and a 4:40 pace — that is, TrackBack "improving" the result, which the PRD explicitly promised not to do. But automatic trimming would also guess for the user: the track may be right and the Original's GPS bad from the very start. Without an explicit owner of the decision two stories would get mutually exclusive tests
- **Rule:** the core always computes **two** quantities: the full length of the track and `UsedTrackLength` — the part consistent with the Original's time and a plausible speed. The source of the speed is taken in strict priority: (1) a real sensor, if the Original's `device_info` declares a footpod, a wheel sensor or a power meter; (2) the maximum for the sport from `AlignmentOptions`. A speed the device derived from GPS must not be treated as a source — after a failure it equals zero and would understate the distance. Which of the two lengths to take is decided by the **user**, not by a heuristic:
    - If they diverge by more than the threshold from `AlignmentOptions`, the Report contains the warning `TRACK_LONGER_THAN_ACTIVITY` of level `blocking` with both numbers.
    - The default behaviour before the user answers is `UsedTrackLength` (the trimmed, conservative variant), so that the preview never shows an inflated pace first.
    - The user can confirm that the track is right; then the client repeats `/api/repair` with `trackLengthMode=full` and gets the result at the full length. The request is repeated with the same files — the server remembers nothing (AD-3).
    - Taking the full length of the track **without** this check or without explicit confirmation is forbidden.

### AD-18 — One registry of codes, the exception carries the code

- **Binds:** FR-10, AD-4, AD-13
- **Prevents:** the shell having nothing to fill `ProblemDetails.code` with because the core's exceptions carry only Ukrainian strings; three independent lists of codes diverging
- **Rule:** the codes of warnings and errors are declared in **one** place in `FitFix.Core`, together with the level (`blocking` | `info`). Every domain exception of the core inherits `FitFixException` and carries a `Code`; `ArgumentException` for user input is forbidden. A test checks that the set of the core's codes equals the set of keys of `i18n/uk.ts`.

### AD-26 — What is right in the Original stays the Original's

- **Binds:** FR-4, FR-5, FR-8, AD-8, AD-17
- **Prevents:** the service redrawing the whole run from the track, including those 25 minutes where the GPS wrote the truth; real positions shifting by a few metres **everywhere**, while a route drawn in an editor is an idealisation that cuts corners and does not know which side of the path the person ran on
- **Rule:** geometry is taken from the track **only in Estimated zones** (AD-25, story 1.9). In Measured zones the coordinates and the altitude stay their own — those the watch recorded, after cleaning the impossible points (AD-25). The track in an Estimated zone gives the **increment** of distance between the Anchors that bound it, not an absolute position: otherwise the seam between the sources would jump.
- **Rule:** distance is **no longer** equal to the chosen length of the track. It is a sum: real stretches are counted over the Original's own positions, estimated ones over the track. The inflation from GPS jitter on measured stretches (typically 1–3 %) is accepted deliberately as the price of real data — Ілля's decision of 2026-11-23: "this is correct, real data". Smoothing real coordinates is forbidden: it would bring back an approximation exactly where it has just been removed.
- **Rule:** the Report shows both numbers — the length of the track and the resulting distance — and they legitimately differ. Monotonicity (AD-8) stays: distance does not decrease anywhere. The choice of the track length (AD-17) concerns only the budget of Estimated zones, because only they take metres from the track.

### AD-27 — A track may cover only part of the activity

- **Binds:** FR-4, FR-5, AD-17, AD-26
- **Prevents:** a person having to draw all 50 km to fix 5 broken ones; and the silent assumption that the first Anchor is the start of the track and the finish is its end
- **Rule:** the Reference track is a **stretch** of the route, not necessarily all of it. It is attached to the activity by Anchors at its ends: the start of the fragment to the last true GPS point before the failure, the end to the first one after it. When there are no true points on one side or the other, that end becomes the boundary of the activity (start or finish). A fragment that attaches at neither end is a refusal with a code, not a guess.
- **Rule:** `Aligner.Measure` no longer starts the chain from `(0, 0, 0)`, and `EndingAt` does not pin the finish to the end of the track if the track is a fragment. Outside the span of the fragment the geometry and the distance stay their own (AD-26); the fragment gives an increment only between its own Anchors, and only this increment falls under the choice of length (AD-17).
- **Rule:** the service **detects** a fragment itself — by the Anchors collapsing into one continuous window while the track is noticeably shorter than the activity's own distance — and does not use it silently: it is a warning of level `blocking` with a confirmation (AD-22), like an over-long track. Ілля's decision of 2026-11-23.

> **AD-27, extended (2026-11-30, Story 7.1):** a fragment is one **or more** spans. A reference track may be built from several parts (`ReferenceTrack.FromParts`), one per broken stretch in the order they are run; each part is attached by its own two ends under the rules above, taken in order and each claiming seconds only from where the one before it ended; a part that finds no place is the refusal `TRACK_ATTACHES_NOWHERE` naming it. `Alignment.Spans` lists every span and `Alignment.Reach` is their envelope; the smoothing window and the bridging of a blind second are clipped at the span they are in. A track of one part is exactly what it was.
- **Rule (2026-12-09, a dead distance field):** whether a track is a fragment is judged against the distance the activity measured for itself, and a watch whose distance field stood still while the athlete ran claims less than it covered, so the positions inside every stuck stretch (`DeviceDistanceStall`) are added to the claim. A track that is a fragment only by that supplement and finds no place on the activity is a whole route and is answered as one, never refused. In the whole-route mechanism the seeded start is not checked against a first fix near the start line when the activity *opens* inside a frozen stretch: nothing there could have contradicted it, and the first believed fix may lie as far down the track as the speed allows.

### AD-28 — The original's own GPS is read once, and `/api/inspect` carries it

- **Binds:** FR-1, FR-3, AD-5, AD-9, AD-14, AD-15, AD-16, AD-25, AD-27
- **Prevents:** a map of "where the watch spoke" drawn from the raw series (a frozen watch repeats a place it left minutes ago), a page that guesses the broken stretch from the positions (the real 5 km file has positions that keep coming after its GPS broke), and a second endpoint that makes the athlete upload the same 20 MB twice
- **Rule:** `OriginalGps.Read` in the core is the one owner of the question. It runs the repair's own sequence (impossible pauses struck out, positions cleaned, the stall found on the series as recorded) and answers with the positions that can be trusted, one per record and null where there is none (AD-5), and the broken stretches as intervals of seconds. A position is not trusted when cleaning discarded it, when the position detector condemns it (`GpsStallDetector`), or when it lies inside a run where the device's own distance stopped growing (`DeviceDistanceStall`: at least `StallMinimumSeconds`, not inside a pause, not with a cadence recorded and all zero). A stretch is a gap between trusted positions longer than `EstimatedZoneGapSeconds` of moving time, from the last trusted position before it to the first after it or to the end; `froze` when it overlaps a condemned span, `noPositions` otherwise. An activity with no position has no stretch.
- **Rule (2026-11-29, after the Epic 6 retrospective):** the condemned spans are read in one place, `GpsFreezes.Find`, and by everything that decides what a position is evidence of: the inspection, the anchor search (`Aligner.Measure`) and the fragment's attachment (`Aligner.AttachingFragment`). A position inside a span anchors nothing, so the stretch it covers is estimated; the repair and the entry map cannot disagree about where the GPS broke. A file that declares a speed sensor has no distance-stuck spans: its distance is a footpod's, and a footpod that stops says nothing about the GPS.
- **Rule:** `POST /api/inspect` for an original carries both (`latitude`, `longitude`, `brokenStretches`), transcribed by hand-written DTOs (AD-14). No derived value travels: no length of a stretch, no share of the activity. No coordinate is ever logged (AD-9).
- **Revisit when:** the service is hosted for phones on slow links. A two-hour run is about 150 kB of coordinates on every original upload, wanted only when the athlete chooses to draw; at that point the intervals stay in `/api/inspect` and the positions move to a second request.
- **Rule (2026-12-09, what a freeze is):** (a) a position stall (`GpsStallDetector`) is a freeze only when the positions leave the spot with a step the athlete could not have taken; a stop the athlete walks away from, on a watch that records no cadence and no pause marks, is not one. (b) The device's own distance counts as dead when it crawls under `DeviceDistanceStallMaxSpeedMetersPerSecond` (0.3 m/s) for at least `DeviceDistanceCrawlMinimumSeconds` (5 min): shorter, a drifting stand is read by the strict rule only. A crawl of twenty-eight minutes is one stretch, not islands of live-looking positions between runs.

### AD-19 — The structure of the written FIT is an invariant

- **Binds:** FR-6, FR-11, SM-2
- **Prevents:** a file that imports into Strava today and stops importing after a refactoring because the order of messages or the totals changed unnoticed
- **Rule:** the written FIT always has the order `file_id → event(timer start) → record × N → event(timer stop_all) → lap × M → session → activity`. `total_elapsed_time` equals the Original's time (±1 s), `total_timer_time` takes pauses into account (AD-7), `total_distance` equals the sum of the steps of the distance series — its own in measured zones, taken from the track in estimated ones (AD-26) — and need not equal either `TrackLength` or `UsedTrackLength`. `activity.local_timestamp` is computed from the offset read from the Original's `ActivityMesg` (`OriginalActivity.UtcOffsetSeconds`, zero when the file states none or states an offset no time zone has); the writer takes it from the model and has no offset parameter, so no shell passes one and the CLI and the API write the same bytes (Story 1.10). The Original's pauses are **not** carried into the repaired file as events — there is no room for them in this order, so repairing an already repaired file inflates the distance again; the decision stays with story 1.10. `total_timer_time` equals the wall-clock time minus the pauses, and a `lap` message is written for every interval of the lap partition (story 1.6), with `lap_trigger` and a recomputed distance. `file_id` carries `manufacturer`, `product` and `serial_number` from the Original unchanged (`OriginalActivity.Device`, the raw values, so a profile a newer watch writes still travels) — not `Manufacturer.Development`, which is written only when the Original states no device; `time_created` stays the creation time of the repaired file. A test checks both the order of the messages and the totals.
- **Rule (2026-12-10, every message states its definition):** the writer sends each message through `FitMessageEncoder`, which writes a new definition whenever the fields or their sizes differ from the message before; nothing is ever fitted into an earlier definition. The SDK fills such a gap through its shared message template, which then keeps a value, and every later message of that type in the process — encoded or decoded — is born with it: one repaired file with dropped power would otherwise put a power field into every power-free file after it. A value the record, lap or session lacks is written as no field at all. The reader treats FIT's invalid value as no reading. (Replaces the 2026-12-09 rule that filled absent sensor fields with the invalid value, which covered neither laps, the session nor float fields.)

### AD-20 — Zones are explicit intervals from one source

- **Binds:** FR-9, FR-10
- **Prevents:** the boundary of the Measured zone appearing in three places, and the "zone = prefix up to the first failure" model breaking when the GPS recovers after a gap
- **Rule:** the Report carries `Zones` — a list of intervals `(Start, End, Kind)`, where `Kind` is `measured` or `estimated`. It is the single source for the band on the chart, for the marker on the map and for the text of the warnings. Assuming that the measured zone is always a single prefix of the activity is forbidden.

### AD-21 — Smoothing does not cross the boundaries of pauses and Anchors

- **Binds:** FR-5, AD-7
- **Prevents:** a moving average smearing movement into a pause — the distance formally does not grow during pauses, but the pace before and after the pause becomes false
- **Rule:** the smoothing window is clipped by the boundaries of pauses and does not cross them. Monotonicity (AD-8) is checked **after** smoothing, not instead of it.

### AD-22 — All errors come out the same way

- **Binds:** FR-1, FR-2, FR-10, `FitFix.Api`
- **Prevents:** a 413 from Kestrel returning an empty body so that the UI has no code for its dictionary; warnings without a level forcing UJ-2 through a confirmation gate invented for UJ-1
- **Rule:** every error response is a `ProblemDetails` (RFC 9457) with a `code` field from the AD-18 registry, including exceeding the size (`FILE_TOO_LARGE`, 413) and an unexpected error (`INTERNAL_ERROR`, 500). Problems with the input are 400. Downloading the repaired file is blocked only by warnings of level `blocking` and only until the user's explicit confirmation; `info` blocks nothing. Confirming `TRACK_LONGER_THAN_ACTIVITY` does not merely lift the gate but changes the result — the client repeats the request with `trackLengthMode=full` (AD-17).

### AD-23 — Thinning only in the UI, one index

- **Binds:** FR-8, FR-9, AD-5, SM-3
- **Prevents:** the client thinning differently for the map and for the chart, so that hover passes into a second index space and shows the wrong point
- **Rule:** thinning happens only in `web/` and only for rendering. A thinned point keeps the **original** index of the record; hover always works in the Original's index space. The `/api/repair` response is compressed (gzip/brotli); if the uncompressed body exceeds the budget of `FITFIX_MAX_RESPONSE_BYTES`, that is a configuration error, not a ground for thinning on the server (AD-5).

### AD-24 — The Original's laps are part of the model

- **Binds:** FR-6
- **Prevents:** "the writer will recompute the laps", which structurally has no data about the Original's laps because nobody read them
- **Rule:** `OriginalActivity` carries `Laps` — intervals from the Original's `lap` messages. The core recomputes their distances by the Alignment and hands them over in `ActivitySummary` (AD-16); the writer transcribes. This is an MVP requirement, not deferred work.

### AD-25 — Physically impossible points are discarded before everything else

- **Binds:** FR-3, FR-4, FR-8, FR-9
- **Prevents:** one implementer merely not taking a garbage point into the Anchors while another also draws it on the map; the first "valid" point turning out to be a spike, and the compatibility check falsely shouting `TRACK_FAR_FROM_ORIGINAL`
- **Rule:** a GPS point of the Original is discarded if its distance from the previous valid position is greater than what the sport's maximum from `AlignmentOptions` covers in the time between them — but the time is estimated on a basis no shorter than `ImpossibleSpeedJudgedOverSeconds`, otherwise one second of GPS jitter reads as an impossibility (measured: 265 of 1300 real points on a 1 Hz file, 5 m/s, jitter 5 m). The criterion is physical impossibility over time, **not** distance: a trip across several cities stays whole. An interval that the speed cannot judge (zero or negative) is not an impossibility.
- **Rule:** The leading position has nothing behind it to judge it by, so it is decided by a vote: it is accepted if at least one of the following `LeadingAgreementPositions` positioned records that stands **in another place** reaches it (closer than `StallRadiusMeters` is the same place and has no vote). Each vote is measured by one span from the candidate, not by the sum of step tolerances. A single look ahead does not do this: a spike of two records confirms itself (measured: 2159 of 2161 positions discarded and a false `TRACK_FAR_FROM_ORIGINAL`).
- **Rule:** A reference is considered stale while unresolved garbage stands behind it, not for a fixed time after the last discard; a stale reference vouches for no longer than `StaleReferenceVouchesForSeconds`. When discards run consecutively for longer than the vote looks, the reference is re-chosen by the same vote — otherwise a spike in the middle of an activity takes everything after it with it (measured: 80 s of garbage — all of the next 300 real positions).
- **Rule:** Cleaning is performed in the core **before** the compatibility check (FR-3), before the Anchor search and before the preview series are built, so a discarded point exists neither for the map nor for the zones. The frozen-GPS detector, instead, reads the series as it arrived: a zeroed position is not evidence of standing still, and stitching its window across the hole invents a failure that did not exist (measured: a freeze of 195 s on a run where there was none). The number of discarded points goes into the Report and raises the code `POSITIONS_DISCARDED` of level `info`.

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| Naming (C#) | Types and members are PascalCase, in English. XML docs and comments are in English, referencing FR/SM (since 2026-11-19 — earlier ones were Ukrainian and are translated when touched). One type, one file. Contract DTOs carry the suffix `Response` / `Request`. |
| Naming (TS) | Components are PascalCase, the rest camelCase. Hooks are `useSomething.ts`. |
| Codes and keys | `SCREAMING_SNAKE`, declared in one place in `FitFix.Core` together with the level (AD-18); the keys of `i18n/uk.ts` equal the codes, and a test checks the equality. |
| Data and formats | JSON is camelCase. Enums are strings. Units are SI (AD-6). Time is UTC ISO-8601. Series are parallel `number[]` arrays with `null` in gaps (AD-5). Errors are `ProblemDetails` with a `code` field (AD-22). |
| State | The core has no state. `FitFix.Api` has no state between requests (AD-3). The front end holds the page's state in one hook; no router and no global store. |
| Configuration | Only environment variables with the prefix `FITFIX_` (+ the standard `ASPNETCORE_*`). There are no secrets, because there are no external services. |
| Logs | `Microsoft.Extensions.Logging` with the console JSON formatter, no third-party libraries. The level is `FITFIX_LOG_LEVEL`. No geodata (AD-9). |
| Tests | The core: xunit, synthetic fixtures generated by code. Real files only from `tests/fixtures/private/`; a test quietly exits without them. The API: integration tests through `WebApplicationFactory`. Mandatory contract tests: the shape of a DTO (AD-14), the equality of the code registry and the dictionary (AD-18), the order of messages and the totals of the FIT (AD-19), the match of `session` values with the report (AD-16). |
| CI | GitHub Actions on every push: `dotnet test`, `npm ci`, `tsc --noEmit`, `npm run build`. Vite does not check types, so the `tsc --noEmit` step is mandatory. |

## Stack

| Name | Version |
| --- | --- |
| .NET SDK (LTS) | 10.0.404 |
| ASP.NET Core | 10.0 |
| Garmin.FIT.Sdk | 21.222.0 |
| xunit | 2.9.3 |
| xunit.runner.visualstudio | 4.0.1 |
| Microsoft.NET.Test.Sdk | 18.12.0 |
| coverlet.collector | 10.1.1 |
| Node.js (build only) | 26 LTS |
| React / react-dom / react-is | 19.3.1 |
| @types/react / @types/react-dom | 19.3.0 |
| @types/node | 26.6.6 |
| Vite | 8.3.8 |
| @vitejs/plugin-react | 6.3.0 |
| TypeScript | 7.0.2 |
| tailwindcss / @tailwindcss/vite | 4.3.5 |
| react-leaflet | 5.0.0 |
| leaflet | 1.9.4 |
| recharts | 3.11.0 |
| lucide-react | 1.76.0 |
| @fontsource/unbounded / @fontsource/manrope | 5.3.0 |
| Map tiles | CARTO dark_all (free tier, with attribution) — replaced by OpenStreetMap tiles darkened in CSS, because CARTO without a key serves a watermark |
| Base images | `node:26-alpine`, `mcr.microsoft.com/dotnet/sdk:10.0`, `mcr.microsoft.com/dotnet/aspnet:10.0-alpine` |

The versions were checked against the npm and NuGet registries and the .NET release channel on 2026-11-19. `global.json` has `rollForward: latestFeature`, so the ".NET SDK" row here is a checked minimum, not a hard pin.

## Structural Seed
- **Rule (2026-12-01, islands):** a stretch that moves like a ride in the wrong place passes every neighbour test, so the vote alone seats it as the route (measured: two real cycling originals carried to Lima and back kept dozens of minutes of Lima as trusted positions). Before the vote, `GpsCleaner` splits the series at every step that is impossible in time **and** longer than `IslandJumpMeters` (5 km: below that a watch merely drifts between buildings, and the 5 km original's validated repair opens with such stretches), and keeps the chain of stretches, each reachable from the one before, that carries the most positions. A stretch is discarded only when it lies **between** the first and last kept stretch (the athlete provably came back) and holds more positions than `LeadingAgreementPositions` (smaller bursts stay with the vote). Stretches at either end of the series are left to the vote. The inspection reports the discarded span as a broken stretch like any other (AD-28), so the athlete can draw it (AD-27).

### Containers and the data flow

```mermaid
flowchart TD
    User["User"] -->|"2 files, drag and drop"| SPA["SPA: Upload / Processing / Result"]
    SPA -->|"POST /api/inspect (role: original or track)"| Api["FitFix.Api"]
    SPA -->|"POST /api/repair (multipart)"| Api
    Api --> Readers["Core: FitActivityReader / TrackReader"]
    Readers --> Models["Core: OriginalActivity + ReferenceTrack"]
    Models --> Repair["Core: Aligner → RepairService"]
    Repair --> Summary["Core: ActivitySummary + Zones"]
    Summary --> Writer["Core: FitActivityWriter"]
    Summary --> Dto["Api: Contracts DTO"]
    Writer --> Dto
    Dto -->|"JSON: report + series + FIT in base64"| SPA
    SPA -->|"Blob → file download"| User
    SPA -->|"confirmation: trackLengthMode=full"| Api
```

### The API surface

| Method and path | Input | Output |
| --- | --- | --- |
| `POST /api/inspect` | one file + a mandatory `role` | a discriminated response: for `original` — the sport, the start, the duration, the recorded distance, the number of records, whether there is GPS; for `track` — the length, the number of points, whether there is altitude |
| `POST /api/repair` | `original` + `track` (multipart) + an optional `trackLengthMode` (`used` by default, `full` after confirmation) | the report, `ActivitySummary` before and after, `Zones`, the preview series, the FIT in base64, warnings with codes and levels |
| `GET /health` | — | a liveness signal for the healthcheck |

### Packaging and environments

```mermaid
flowchart LR
    subgraph Build["Image build (multi-stage)"]
        N["node:26-alpine<br/>npm ci + tsc --noEmit + vite build"] --> W["wwwroot/"]
        D["dotnet/sdk:10.0<br/>dotnet publish"] --> P["publish/"]
        W --> P
    end
    P --> R["dotnet/aspnet:10.0-alpine<br/>user app, read-only file system"]
    R --> C["docker compose up<br/>localhost:8080"]
```

There are two environments: **dev** (Vite proxies `/api` to `dotnet run`) and **local-docker** (one image, `docker compose up`, `localhost:8080`). The image is tagged `fitfix:local`; there was no image registry in the MVP and CI did not publish the image (since then the service is deployed to Cloud Run, see the runbook). The container runs as the unprivileged user `app`, the file system is mounted read-only (possible thanks to AD-3), and the healthcheck is `GET /health`.

Environment variables — the complete inventory at the time of writing (later ones — `PORT`, the rate-limit, proxy and timeout settings and `FITFIX_VERSION` / `FITFIX_BUILT_ON` — are in the runbook):

| Variable | Default | Purpose |
| --- | --- | --- |
| `FITFIX_MAX_UPLOAD_BYTES` | `20971520` | the limit per file (AD-13) |
| `FITFIX_MAX_RESPONSE_BYTES` | `33554432` | the budget of an uncompressed response (AD-23) |
| `FITFIX_LOG_LEVEL` | `Information` | the log level (AD-9) |
| `ASPNETCORE_HTTP_PORTS` | `8080` | the port in the container |

### The source tree

```text
fitfix/
  src/
    FitFix.Core/        # the core: Geo, ReferenceTrack, Aligner, GpsStallDetector,
                        #           RepairService, ActivitySummary, FitFixException + the code registry
      Fit/              # reading and writing FIT (Garmin.FIT.Sdk)
      Tracks/           # GPX, TCX, detecting the format from the content
    FitFix.Api/
      Contracts/        # hand-written DTOs (AD-14)
    FitFix.Cli/         # fitfix repair
  web/
    src/
      components/       # Dropzone, MetricCard, Map, Chart, ZoneBar, Warnings
      hooks/            # useRepair — all of the page's state
      i18n/uk.ts        # all human strings, keys = codes
  tests/
    FitFix.Core.Tests/
    FitFix.Api.Tests/   # integration + contract
    fixtures/private/   # real files, not in the repository
  .github/workflows/    # CI: dotnet test + tsc --noEmit + vite build
```

## Capability → Architecture Map

| Capability / Area | Lives in | Governed by |
| --- | --- | --- |
| FR-1, FR-2 Accepting files | `FitFix.Api` + `Core/Fit`, `Core/Tracks` | AD-2, AD-13, AD-15 |
| FR-3 Compatibility check | `Core/Aligner` | AD-17, AD-18 |
| FR-4, FR-5 Anchors and interpolation | `Core/Aligner`, `Core/RepairService` | AD-7, AD-8, AD-10, AD-21 |
| FR-6 Generating the FIT | `Core/Fit/FitActivityWriter` | AD-16, AD-19, AD-24 |
| FR-7…FR-10 Preview and warnings | `web/` + `Core/ActivitySummary` | AD-4, AD-5, AD-6, AD-14, AD-20, AD-22, AD-23 |
| FR-11 Delivering the file | `FitFix.Api` → `web/` | AD-3, AD-22 |
| FR-12 CLI | `FitFix.Cli` | AD-1, AD-10, AD-19 |
| Packaging and CI | `Dockerfile`, `compose.yaml`, `.github/workflows` | AD-12 |

## Open Questions

| Question | State |
| --- | --- |
| **OQ-1.** A track longer than the real movement | **Resolved** → AD-17: we warn the user and give a choice. By default the trimmed length is taken, with confirmation the full one. The decision belongs to the user, not to a heuristic. |
| **OQ-2.** Is a "trust the time from the track" mode needed when the track has correct timestamps from another device | Open. Does not block the MVP: such a mode would be a different scenario, not a different architecture. Come back when a second real case appears. |
| **OQ-3.** Whether to keep the Original's `file_id` | **Resolved (2026-11-19):** we carry the maker, the model and the serial number over from the Original as they are, so that Strava shows the watch and credits the gear. The consequence is accepted deliberately: the repaired file is indistinguishable from a device's recording. The rule is in AD-19. |
| **The same file in both roles** | **Deferred by the user's decision (2026-11-19).** If the Original and the track are one file, `/api/inspect` will accept it in both roles (a FIT is valid both as an activity and as a track), and `/api/repair` will align the activity along its own broken GPS and return a broken distance that looks repaired. Not a crash but a silently wrong answer. The cheapest safeguard is comparing the contents of the two parts of the request in the shell. |
| Whether to fix the AD-10 violations in the existing code in a separate story | **Closed** by story 1.3 (2026-11-20): all thresholds moved into `AlignmentOptions`, there are no defaults in the core's public signatures, and a reflection test catches the return of an optional parameter. The cleaning thresholds from 1.4 (`ImpossibleSpeedJudgedOverSeconds`, `LeadingAgreementPositions`, `StaleReferenceVouchesForSeconds`) live there too. |

## Deferred

| Deferred | Why it can wait |
| --- | --- |
| Strava integration (FR-13…FR-15) | A separate epic after the MVP. AD-2 guarantees that Streams will become one more mapper and the core will not have to be touched. |
| Choosing the longest Anchor chain (DP / LIS) | Done (the DP in `Aligner.LongestChain`); kept here as history. A greedy set passed SM-1 first. |
| Public hosting, rate limiting, anti-abuse | Done since: Cloud Run, a rate limit, request timeouts and a privacy note (see the runbook and `docs/PRIVACY.md`). |
| E2E Playwright | The most expensive to maintain for one developer; unit, integration and contract tests cover the algorithm and the contract. |
| A result screen without a delta | When the GPS did not glitch, all four metrics show the same number, and a screen built on "was → now" loses its meaning. Deferred by the user's decision; it needs a state of its own, not a layout tweak. |
| A re-upload indicator | Confirming "the track is right" (AD-17) makes the client send both files a second time — this is the price of AD-3. Story 3.5 does not require showing the progress of this second upload. Deferred. |
| The user entering the speed by hand | A fallback source for `UsedTrackLength` when there is neither a sensor nor trust in the sport. Outside the MVP: it is an extra question in a flow that promises 60 seconds. |
| English localisation | AD-4 and AD-18 make it mechanical: a second dictionary, zero changes in the contract. |
| Drawing a route on a map | Drawing a stretch is done (Epics 5–7); snapping to roads remains — it needs an external routing service and a privacy decision (see `deferred-work.md`). |
| Migrating to `xunit.v3` 4.0.3 | The current tests run on 2.9.3; the 2.x line is in maintenance mode, but this is work with no effect for the user. |
| Leaflet 2.0 | Currently in beta; `react-leaflet` 5 follows 1.9.4. The move is a major of its own. |
| Observability beyond logs | One local instance with no SLA; AD-9 limits what can be collected at all. |
