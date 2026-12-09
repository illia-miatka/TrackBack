---
title: 'Story 6.2 — Draw the broken stretch before the first repair'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
baseline_commit: '039eb203917afbde4b5dbba99d15db021ed6b8f1'
review_loop_iteration: 0
context: ['{project-root}/docs/implementation-artifacts/epic-6-context.md']
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** An athlete with no route file has nothing to offer the track zone, and the service now knows where the original's own GPS broke (6.1), but the page cannot use it: the only way to draw a stretch is on the result of a first repair that needs a track.

**Approach:** Once the original is accepted, has at least one broken stretch with a trusted position to start from, and no track is chosen, a button beside the track zone opens a map of the original's own trusted positions with the two ends of the chosen broken stretch. The athlete draws exactly as in Story 5.4; confirming runs the repair on that same screen with the drawn line as the fragment, coverage stated as fragment, and the ordinary result follows. Several broken stretches get the chooser of Story 5.x (the longest first).

## Boundaries & Constraints

**Always:** Everything the map shows comes from the original's inspection; the page derives no break and no position (AD-14, AD-28). The drawn line is sent as the track in the existing request, with `trackCoverage=fragment` (AD-27); the track zone then holds the drawn file like any other, so a later answer repeats it. Keyboard-only drawing with every action reversible, as in 5.4. Strings only in `uk.ts`, colours only in `theme.css` (AD-18). The button is not offered while a track is chosen.

**Never:** No new endpoint and no change to the repair. No whole-route drawing. No second confirmation: drawing was the confirmation Story 5.2 asks for. No snapping to roads. Leaving the entry map without confirming loses only the drawing.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Offered | Original accepted with a break that has a start end, no track | Button beside the track zone | N/A |
| Track chosen | A track is in the zone | No button | N/A |
| Nothing to draw on | No break, or no trusted position on either side of it | No button (Story 6.3 says why) | N/A |
| A break from the first second | No trusted position before it, one after it | A stretch with a finish end only; the line opens on the first point drawn (2026-12-09) | N/A |
| Several breaks | Two or more with ends | Chooser, longest chosen; its end pins show | N/A |
| Tail break | GPS never came back | Line is start end, points; no finish end | N/A |
| Middle break | GPS returned | Line is start end, points, finish end | N/A |
| Confirmed | Points placed, answered | Result screen shows, track zone holds the drawn file | N/A |
| Refused or unreachable | Service answers a code or nothing | The map stays with its points and says so in the dictionary's words | Code text or the map's own failed sentence |
| Cleared original | Original removed or replaced | Entry map closes, drawing is dropped | N/A |

</frozen-after-approval>

## Code Map

- `src/FitFix.Api/Contracts/InspectResponse.cs`, `InspectEndpoint.cs` -- the original's answer gains `secondsFromStart` per record (AD-5, as the repair's series carry it): without it the page cannot tell which record a break's seconds name.
- `web/src/api/inspect.ts`, `web/src/test/fixtures.ts` -- the field in the type and the fixture.
- `web/src/drawing.ts` -- `stretchesOfInspection`: `DrawableStretch[]` from `brokenStretches`, positions and seconds; the same type `drawableStretches` returns.
- `web/src/components/StretchDrawing.tsx` -- `StretchChooser` extracted from `RouteMap`, used by both maps.
- `web/src/components/RouteMap.tsx` -- export `pins`, `FitBounds`, `Labelled`, `tileUrl`, `originalSegments`; use `StretchChooser`.
- `web/src/components/EntryMap.tsx` (new) -- the map and drawing before any repair.
- `web/src/components/Dropzone.tsx` -- `onDescribed`: the original's inspection to its parent.
- `web/src/App.tsx` -- holds the inspection, offers the button, runs the repair from the drawing.
- `web/src/i18n/uk.ts` -- button, entry map label, hint.

## Tasks & Acceptance

**Execution:**
- [x] API: `secondsFromStart` on the original inspection, with the shape test
- [x] `drawing.ts` + test -- `stretchesOfInspection` for tail, middle, several, no start end
- [x] `StretchChooser` extracted; `RouteMap` keeps its tests green
- [x] `EntryMap.tsx` + tests -- positions, end pins, drawing, chooser, failure message
- [x] `Dropzone`, `App` + tests -- offer rules, repair from a drawing, track zone holds the drawn file, replacing the original closes the map

**Acceptance Criteria:**
- Given the fixture original (frozen from record 1300) and no track, when the page shows the zones, then the draw button is there; with a track chosen it is not.
- Given the entry map, when the athlete places points and confirms, then the request carries the drawn GPX as the track with `trackCoverage=fragment` and the result screen appears.
- Given a refusal, when confirming, then the map stays with its points and shows the service's sentence.

## Verification

**Commands:**
- `dotnet test` and `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` -- expected: pass

## Implementation Notes

- The page keeps the original's inspection (\`Dropzone.onDescribed\`, null while there is none), so "accepted" is implied by having one; \`canDrawEntry\` is true when \`stretchesOfInspection\` finds a stretch with a start end. The button shows when that holds, no track is chosen and the map is closed.
- \`EntryMap\` is the map with drawing always on: the original's trusted positions dashed as the original, the chosen stretch's end pins, \`DrawingLayer\`, \`DrawingToolbar\`. Confirming goes through the existing \`drawStretch\` (the drawn file becomes the track, coverage \`fragment\`), a refusal is mapped to the dictionary's sentence exactly as the result screen does.
- \`StretchChooser\` is shared with \`RouteMap\`; choosing another stretch on the entry map drops the points drawn for the first.
- \`secondsFromStart\` joined the original's inspection: a base quantity, one per record, the core's own seconds.
- 291 core, 133 API, 349 web tests, typecheck and build pass. Mutations checked: default to the first stretch, no reset on choice, offer with a track, map surviving a replaced original; each fails a test. Offering before acceptance was a redundant guard and is gone.
- Reviewers skipped (standing instruction to spend fewer tokens). Not looked at in a real browser: the private pair cannot be served to it, so how the entry map reads on the real file, and on a phone, is unseen.
