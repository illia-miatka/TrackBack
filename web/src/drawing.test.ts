import { describe, expect, it } from 'vitest';

import type { TrustZone } from './api/repair';
import {
  addPoint,
  clearPoints,
  drawnGpx,
  drawnLine,
  emptyHistory,
  redo,
  removeLastPoint,
  drawableStretches,
  longestStretch,
  stretchesOfInspection,
  undo,
  type Point,
} from './drawing';

const route: Point[] = Array.from({ length: 10 }, (_, i): Point => [50 + i * 0.01, 30 + i * 0.01]);
const seconds = Array.from({ length: 10 }, (_, i) => i);
const measured = (fromSeconds: number, toSeconds: number): TrustZone => ({
  kind: 'measured',
  fromSeconds,
  toSeconds,
});
const estimated = (fromSeconds: number, toSeconds: number): TrustZone => ({
  kind: 'estimated',
  fromSeconds,
  toSeconds,
});

describe('drawableStretches', () => {
  it('a tail has a start end and no finish end', () => {
    expect(drawableStretches([measured(0, 5), estimated(5, 9)], seconds, route)).toEqual([
      { fromSeconds: 5, toSeconds: 9, ends: { start: route[5] } },
    ]);
  });

  it('a middle stretch has the last measured record before and the first after', () => {
    // The record at 7 belongs to the estimated zone that ends there, so the finish is record 8.
    expect(
      drawableStretches([measured(0, 3), estimated(3, 7), measured(7, 9)], seconds, route),
    ).toEqual([{ fromSeconds: 3, toSeconds: 7, ends: { start: route[3], finish: route[8] } }]);
  });

  it('is empty when the whole run was measured', () => {
    expect(drawableStretches([measured(0, 9)], seconds, route)).toEqual([]);
  });

  it('is empty when the estimate begins at the first record: nothing to start from', () => {
    expect(drawableStretches([estimated(0, 4), measured(4, 9)], seconds, route)).toEqual([]);
  });

  it('lists every estimated stretch that follows a measured one, in order', () => {
    const stretches = drawableStretches(
      [estimated(0, 1), measured(1, 3), estimated(3, 5), measured(5, 7), estimated(7, 9)],
      seconds,
      route,
    );

    expect(stretches.map((stretch) => [stretch.fromSeconds, stretch.toSeconds])).toEqual([
      [3, 5],
      [7, 9],
    ]);
    expect(stretches[0]?.ends).toEqual({ start: route[3], finish: route[6] });
    expect(stretches[1]?.ends).toEqual({ start: route[7] });
  });
});

describe('longestStretch', () => {
  const stretch = (fromSeconds: number, toSeconds: number) => ({
    fromSeconds,
    toSeconds,
    ends: { start: route[0] as Point },
  });

  it('picks the longest, and the first of equals', () => {
    expect(longestStretch([stretch(0, 3), stretch(4, 12), stretch(13, 20)])).toBe(1);
    expect(longestStretch([stretch(0, 5), stretch(6, 11)])).toBe(0);
  });

  it('is zero for one stretch, and for none', () => {
    expect(longestStretch([stretch(0, 3)])).toBe(0);
    expect(longestStretch([])).toBe(0);
  });
});

describe('history', () => {
  const a: Point = [1, 1];
  const b: Point = [2, 2];

  it('adds points in order and undoes and redoes them', () => {
    const drawn = addPoint(addPoint(emptyHistory, a), b);
    expect(drawn.present).toEqual([a, b]);

    const undone = undo(drawn);
    expect(undone.present).toEqual([a]);
    expect(redo(undone).present).toEqual([a, b]);
  });

  it('a new action forgets what could have been redone', () => {
    const afterUndo = undo(addPoint(addPoint(emptyHistory, a), b));
    expect(addPoint(afterUndo, [3, 3]).future).toEqual([]);
  });

  it('removing the last point is itself undone by undo', () => {
    const drawn = addPoint(addPoint(emptyHistory, a), b);
    const removed = removeLastPoint(drawn);
    expect(removed.present).toEqual([a]);
    expect(undo(removed).present).toEqual([a, b]);
  });

  it('clear is undone by undo, so every action has an inverse', () => {
    const drawn = addPoint(addPoint(emptyHistory, a), b);
    expect(clearPoints(drawn).present).toEqual([]);
    expect(undo(clearPoints(drawn)).present).toEqual([a, b]);
  });

  it('removing from or clearing an empty drawing changes nothing and records nothing', () => {
    expect(removeLastPoint(emptyHistory)).toBe(emptyHistory);
    expect(clearPoints(emptyHistory)).toBe(emptyHistory);
  });

  it('undo and redo at the ends of the history change nothing', () => {
    expect(undo(emptyHistory)).toBe(emptyHistory);
    expect(redo(emptyHistory)).toBe(emptyHistory);
  });
});

describe('drawnLine and drawnGpx', () => {
  it('runs from the start end through the points to the finish end', () => {
    const points: Point[] = [[1, 1]];
    expect(drawnLine({ start: [0, 0], finish: [2, 2] }, points)).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
    expect(drawnLine({ start: [0, 0] }, points)).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });

  it('a stretch with no start end opens at the first point drawn', () => {
    expect(drawnLine({ finish: [2, 2] }, [[1, 1]])).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });

  it('writes one trkpt per point in order, with no time and no altitude', () => {
    const gpx = drawnGpx([
      [
        [50.1, 30.2],
        [50.3, 30.4],
      ],
    ]);
    const parsed = new DOMParser().parseFromString(gpx, 'application/xml');

    expect(parsed.querySelector('parsererror')).toBeNull();
    const points = [...parsed.getElementsByTagName('trkpt')];
    expect(points.map((p) => [p.getAttribute('lat'), p.getAttribute('lon')])).toEqual([
      ['50.1', '30.2'],
      ['50.3', '30.4'],
    ]);
    expect(gpx).not.toMatch(/<time|<ele/);
  });
});

describe('stretchesOfInspection', () => {
  const at = (i: number) => 50 + i * 0.01;
  const inspection = (
    positioned: readonly boolean[],
    brokenStretches: { kind: 'froze' | 'noPositions'; fromSeconds: number; toSeconds: number }[],
  ) => ({
    latitude: positioned.map((on, i) => (on ? at(i) : null)),
    longitude: positioned.map((on, i) => (on ? 30 + i * 0.01 : null)),
    secondsFromStart: positioned.map((_, i) => i),
    brokenStretches,
  });

  it('a tail the GPS never came back from starts at the last trusted position and has no finish', () => {
    const stretches = stretchesOfInspection(
      inspection(
        [true, true, true, false, false, false],
        [{ kind: 'froze', fromSeconds: 2, toSeconds: 5 }],
      ),
    );

    expect(stretches).toEqual([{ fromSeconds: 2, toSeconds: 5, ends: { start: [at(2), 30.02] } }]);
  });

  it('a break the GPS returned from has both ends, the finish being the first position after it', () => {
    const stretches = stretchesOfInspection(
      inspection(
        [true, true, false, false, true, true],
        [{ kind: 'noPositions', fromSeconds: 1, toSeconds: 4 }],
      ),
    );

    expect(stretches[0]?.ends).toEqual({ start: [at(1), 30.01], finish: [at(4), 30.04] });
  });

  it('a break that begins with the activity has only a finish: the line opens wherever it is drawn', () => {
    const stretches = stretchesOfInspection(
      inspection(
        [false, false, true, true],
        [{ kind: 'noPositions', fromSeconds: 0, toSeconds: 2 }],
      ),
    );

    expect(stretches).toEqual([{ fromSeconds: 0, toSeconds: 2, ends: { finish: [at(2), 30.02] } }]);
  });

  it('offers nothing for a break with no trusted position on either side of it', () => {
    expect(
      stretchesOfInspection(
        inspection([false, false, false, false], [{ kind: 'froze', fromSeconds: 0, toSeconds: 3 }]),
      ),
    ).toEqual([]);
  });

  it('lists several in order and none when nothing broke', () => {
    const several = stretchesOfInspection(
      inspection(
        [true, false, false, true, true, false, false],
        [
          { kind: 'noPositions', fromSeconds: 0, toSeconds: 3 },
          { kind: 'froze', fromSeconds: 4, toSeconds: 6 },
        ],
      ),
    );

    expect(several.map((stretch) => stretch.fromSeconds)).toEqual([0, 4]);
    expect(stretchesOfInspection(inspection([true, true], []))).toEqual([]);
  });

  it('finds the records by their seconds and not by their index', () => {
    // Records a minute apart at the end: a pause or a sparse recording, so index 4 is second 60.
    const positioned = [true, true, true, true, false, true];
    const stretches = stretchesOfInspection({
      latitude: positioned.map((on, i) => (on ? at(i) : null)),
      longitude: positioned.map((on, i) => (on ? 30 + i * 0.01 : null)),
      secondsFromStart: [0, 1, 2, 30, 60, 61],
      brokenStretches: [{ kind: 'noPositions', fromSeconds: 30, toSeconds: 61 }],
    });

    expect(stretches[0]?.ends).toEqual({ start: [at(3), 30.03], finish: [at(5), 30.05] });
  });

  it('offers nothing when only a lone position survives: there is no line to draw on', () => {
    expect(
      stretchesOfInspection(
        inspection([true, false, false, false], [{ kind: 'froze', fromSeconds: 0, toSeconds: 3 }]),
      ),
    ).toEqual([]);
  });
});

describe('drawnGpx of several lines (Story 7.4)', () => {
  it('writes one trkseg per line, in the order given, so the service can read them apart', () => {
    const gpx = drawnGpx([
      [
        [50.1, 30.1],
        [50.2, 30.2],
      ],
      [
        [51.1, 31.1],
        [51.2, 31.2],
        [51.3, 31.3],
      ],
    ]);
    const parsed = new DOMParser().parseFromString(gpx, 'application/xml');

    expect(parsed.querySelector('parsererror')).toBeNull();
    const segments = [...parsed.getElementsByTagName('trkseg')];
    expect(segments.map((segment) => segment.getElementsByTagName('trkpt').length)).toEqual([2, 3]);
    expect(segments[1]?.getElementsByTagName('trkpt')[0]?.getAttribute('lat')).toBe('51.1');
  });
});
