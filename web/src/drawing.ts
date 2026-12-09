/**
 * The pure half of drawing a missing stretch on the map (Story 5.4): where the stretch's ends are,
 * the history of the points placed on it, and the GPX the browser sends as the track.
 *
 * Nothing here touches Leaflet or the DOM, so every edge case of the drawing is a unit test and
 * not a click. The ends are read from the series and zones the service sent — the contract carries
 * no derived value and the UI adds none of its own (AD-14).
 */

import type { OriginalInspection } from './api/inspect';
import type { TrustZone } from './api/repair';

/** A position as `[latitude, longitude]`, the order Leaflet and the rest of the web use. */
export type Point = [number, number];

/**
 * The two places the drawn line must meet the watch's own track. A tail has no finish, and a
 * stretch that begins with the activity has no start: the line then opens wherever the athlete's
 * first point is, and the repair attaches it to the beginning of the run (AD-27). At least one end
 * exists, or there is nothing to meet.
 */
export interface StretchEnds {
  readonly start?: Point;
  readonly finish?: Point;
}

/** One estimated stretch the athlete could redraw: when it lasted, and where its ends are. */
export interface DrawableStretch {
  readonly fromSeconds: number;
  readonly toSeconds: number;
  readonly ends: StretchEnds;
}

/**
 * Every estimated stretch that follows a measured one, in the order they were run.
 *
 * A record on a zone's `toSeconds` belongs to the zone that ends there (`MeasuredPositions` in the
 * core), so the start end is the last record at or before the measured zone's end, and the finish
 * end is the first record after the estimated zone's end. Both ends are therefore records whose
 * position is the watch's own (AD-26) — which is what the repair anchors the fragment to.
 *
 * Empty when there is nothing to attach to: the whole run was measured, or the only estimate
 * begins at the first record, which leaves no place the drawn line could start from.
 */
export function drawableStretches(
  zones: readonly TrustZone[],
  secondsFromStart: readonly number[],
  route: readonly Point[],
): DrawableStretch[] {
  const stretches: DrawableStretch[] = [];

  for (const estimated of zones) {
    if (estimated.kind !== 'estimated') continue;
    const before = zones.some(
      (zone) => zone.kind === 'measured' && zone.toSeconds === estimated.fromSeconds,
    );
    if (!before) continue;

    let startIndex = -1;
    for (let i = 0; i < secondsFromStart.length; i++) {
      if ((secondsFromStart[i] ?? Infinity) <= estimated.fromSeconds) startIndex = i;
      else break;
    }
    const start = route[startIndex];
    if (startIndex < 0 || start === undefined) continue;

    const follows = zones.some(
      (zone) => zone.kind === 'measured' && zone.fromSeconds === estimated.toSeconds,
    );
    const finishIndex = secondsFromStart.findIndex((seconds) => seconds > estimated.toSeconds);
    const finish = follows && finishIndex >= 0 ? route[finishIndex] : undefined;

    stretches.push({
      fromSeconds: estimated.fromSeconds,
      toSeconds: estimated.toSeconds,
      ends: finish === undefined ? { start } : { start, finish },
    });
  }

  return stretches;
}

/**
 * The stretches the original's own inspection says are broken, with the places a drawn line must
 * meet the watch's own track (Story 6.2). The start end is the last trusted position at or before
 * the break begins, and a break that begins with the activity has none; the finish end is the first
 * trusted position at or after it ends, and a break the GPS never came back from has none. A break
 * with neither end has no place on the map to draw from and is not offered.
 *
 * Nothing is derived here beyond finding those records: which stretches are broken, and when, is
 * the service's answer (AD-14, AD-28).
 */
export function stretchesOfInspection(
  inspection: Pick<
    OriginalInspection,
    'latitude' | 'longitude' | 'secondsFromStart' | 'brokenStretches'
  >,
): DrawableStretch[] {
  const { latitude, longitude, secondsFromStart, brokenStretches } = inspection;

  // A map has a line to draw on only where two consecutive records carry a position; a lone trusted
  // position is a place and not a route, and offering to draw from it would open nothing.
  const hasLine = latitude.some(
    (lat, i) =>
      lat !== null &&
      lat !== undefined &&
      latitude[i + 1] !== null &&
      latitude[i + 1] !== undefined &&
      longitude[i] !== null &&
      longitude[i + 1] !== null,
  );
  if (!hasLine) return [];

  const positionAt = (i: number): Point | null => {
    const lat = latitude[i];
    const lon = longitude[i];
    return lat === null || lat === undefined || lon === null || lon === undefined
      ? null
      : [lat, lon];
  };

  const stretches: DrawableStretch[] = [];
  for (const broken of brokenStretches) {
    let start: Point | null = null;
    for (let i = 0; i < secondsFromStart.length; i++) {
      if ((secondsFromStart[i] ?? Infinity) > broken.fromSeconds) break;
      start = positionAt(i) ?? start;
    }
    let finish: Point | undefined;
    for (let i = 0; i < secondsFromStart.length; i++) {
      if ((secondsFromStart[i] ?? -Infinity) < broken.toSeconds) continue;
      finish = positionAt(i) ?? undefined;
      if (finish !== undefined) break;
    }

    if (start === null && finish === undefined) continue;

    stretches.push({
      fromSeconds: broken.fromSeconds,
      toSeconds: broken.toSeconds,
      ends: {
        ...(start === null ? {} : { start }),
        ...(finish === undefined ? {} : { finish }),
      },
    });
  }
  return stretches;
}

/**
 * Which stretch to offer first: the longest, the first of equals. The break the watch really had is
 * usually the long one, and a blink of a few seconds is not what anyone opens the drawing for.
 */
export function longestStretch(stretches: readonly DrawableStretch[]): number {
  let longest = 0;
  stretches.forEach((stretch, i) => {
    const best = stretches[longest];
    if (
      best !== undefined &&
      stretch.toSeconds - stretch.fromSeconds > best.toSeconds - best.fromSeconds
    )
      longest = i;
  });
  return longest;
}

/**
 * The points placed so far, with what can be undone and redone. Whole snapshots rather than
 * inverse operations: a drawing is a handful of points, and a snapshot makes every action —
 * including "clear" — reversible without a second implementation of each.
 */
export interface History {
  readonly past: readonly (readonly Point[])[];
  readonly present: readonly Point[];
  readonly future: readonly (readonly Point[])[];
}

export const emptyHistory: History = { past: [], present: [], future: [] };

function commit(history: History, present: readonly Point[]): History {
  return { past: [...history.past, history.present], present, future: [] };
}

export function addPoint(history: History, point: Point): History {
  return commit(history, [...history.present, point]);
}

/** Takes the last point back; on an empty drawing there is nothing to take and nothing to undo. */
export function removeLastPoint(history: History): History {
  return history.present.length === 0 ? history : commit(history, history.present.slice(0, -1));
}

export function clearPoints(history: History): History {
  return history.present.length === 0 ? history : commit(history, []);
}

export function undo(history: History): History {
  const previous = history.past[history.past.length - 1];
  if (previous === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redo(history: History): History {
  const next = history.future[0];
  if (next === undefined) return history;
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

/**
 * The drawn line as the track the repair is asked to use: the start end, the points, and the
 * finish end when there is one. Straight segments between them; no snapping to roads.
 */
export function drawnLine(ends: StretchEnds, points: readonly Point[]): Point[] {
  return [
    ...(ends.start === undefined ? [] : [ends.start]),
    ...points,
    ...(ends.finish === undefined ? [] : [ends.finish]),
  ];
}

/**
 * A GPX 1.1 track with one `<trkseg>` for each drawn line, in the order they are given (Story 7.4):
 * the service reads them apart as the stretches of one fragment when the request says so. No time
 * and no altitude: the repair takes its clock from the Original, and a track without altitude is
 * one the core already handles. Numbers only, so there is nothing to escape.
 */
export function drawnGpx(lines: readonly (readonly Point[])[]): string {
  const segments = lines
    .map(
      (line) =>
        '<trkseg>' +
        line
          .map(([latitude, longitude]) => `<trkpt lat="${latitude}" lon="${longitude}"/>`)
          .join('') +
        '</trkseg>',
    )
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<gpx version="1.1" creator="TrackBack" xmlns="http://www.topografix.com/GPX/1/1">' +
    `<trk>${segments}</trk></gpx>`
  );
}

/** The file the repair request carries. The name is never logged and never shown (AD-9). */
export function drawnTrackFile(lines: readonly (readonly Point[])[]): File {
  return new File([drawnGpx(lines)], 'drawn-stretch.gpx', {
    type: 'application/gpx+xml',
  });
}
