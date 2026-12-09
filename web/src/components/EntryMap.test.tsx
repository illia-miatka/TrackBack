import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EntryMap } from './EntryMap';
import type { DrawAnswer } from './StretchDrawing';
import type { OriginalInspection } from '../api/inspect';
import { uk } from '../i18n/uk';
import { anOriginal } from '../test/fixtures';

/**
 * Story 6.2: the map before any repair. The pure parts (which records a break names) are tested in
 * `drawing.test.ts`; this drives the component through the DOM a person's tools see.
 */

const draw = uk.result.map.draw;
const at = (i: number) => 50 + i * 0.01;
const on = new Set([0, 1, 2, 4, 5, 6]);

/** Ten records, positions at 0, 1, 2, 4, 5, 6: a dropout between 2 and 4, a tail from 6 on. */
const twoBreaks: OriginalInspection = {
  ...anOriginal,
  recordCount: 10,
  latitude: Array.from({ length: 10 }, (_, i) => (on.has(i) ? at(i) : null)),
  longitude: Array.from({ length: 10 }, (_, i) => (on.has(i) ? 30 + i * 0.01 : null)),
  secondsFromStart: Array.from({ length: 10 }, (_, i) => i),
  brokenStretches: [
    { kind: 'noPositions', fromSeconds: 2, toSeconds: 4 },
    { kind: 'froze', fromSeconds: 6, toSeconds: 9 },
  ],
};

function show(
  inspection: OriginalInspection = twoBreaks,
  onDraw: (lines: [number, number][][]) => Promise<DrawAnswer> = async () => ({ ok: true }),
  onClose: () => void = () => {},
) {
  return render(
    <EntryMap inspection={inspection} texts={uk.result.map} onDraw={onDraw} onClose={onClose} />,
  );
}

const map = () => screen.getByRole('region', { name: uk.result.map.label });
const place = () => fireEvent.keyDown(map(), { key: 'Enter' });
const confirm = () => screen.getByRole('button', { name: draw.confirm });
const first = () => screen.getByRole('button', { name: `${draw.stretch} 1 · 0:02–0:04` });
const second = () => screen.getByRole('button', { name: `${draw.stretch} 2 · 0:06–0:09` });

describe('the entry map', () => {
  it('draws the original’s own positions and the ends of the longest stretch, which is chosen', () => {
    const { container } = show();

    expect(container.querySelectorAll('path.route-original').length).toBeGreaterThan(0);
    expect(second()).toHaveAttribute('aria-pressed', 'true');
    // A tail the GPS never left: a start end and no finish end.
    expect(screen.getByRole('button', { name: draw.startEnd })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: draw.finishEnd })).toBeNull();
  });

  it('hands over the chosen stretch’s own ends around the points: a tail ends on the last point', async () => {
    const onDraw = vi.fn(async (_lines: [number, number][][]): Promise<DrawAnswer> => ({
      ok: true,
    }));
    show(twoBreaks, onDraw);
    place();

    await userEvent.click(confirm());

    const line = onDraw.mock.calls[0]?.[0]?.[0] ?? [];
    expect(line).toHaveLength(2);
    expect(line[0]).toEqual([at(6), 30.06]);
  });

  it('a stretch the GPS came back from has a finish end, and the points of the one left stay', async () => {
    const onDraw = vi.fn(async (_lines: [number, number][][]): Promise<DrawAnswer> => ({
      ok: true,
    }));
    show(twoBreaks, onDraw);
    place();
    expect(screen.getByText(`${draw.points} 1`)).toBeInTheDocument();

    await userEvent.click(first());

    expect(screen.getByText(`${draw.points} 0`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: draw.finishEnd })).toBeInTheDocument();
    place();
    await userEvent.click(confirm());

    // Both stretches have points, so both go, in the order they are run (Story 7.4).
    const lines = onDraw.mock.calls[0]?.[0] ?? [];
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveLength(3);
    expect(lines[0]?.[0]).toEqual([at(2), 30.02]);
    expect(lines[0]?.[2]).toEqual([at(4), 30.04]);
    expect(lines[1]?.[0]).toEqual([at(6), 30.06]);
  });

  it('says on the chooser how many points each stretch holds, and keeps them when switching back', async () => {
    show();
    place();
    place();
    await userEvent.click(first());
    place();

    expect(
      screen.getByRole('button', { name: `${draw.stretch} 1 · 0:02–0:04 · ${draw.points} 1` }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: `${draw.stretch} 2 · 0:06–0:09 · ${draw.points} 2` }),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: `${draw.stretch} 2 · 0:06–0:09 · ${draw.points} 2` }),
    );
    expect(screen.getByText(`${draw.points} 2`, { selector: 'span' })).toBeInTheDocument();
  });

  it('confirms with the points on another stretch, and sends only the stretches that have any', async () => {
    const onDraw = vi.fn(async (_lines: [number, number][][]): Promise<DrawAnswer> => ({
      ok: true,
    }));
    show(twoBreaks, onDraw);
    place();
    await userEvent.click(first());

    // Nothing on the stretch on screen, and the button is still there for the other one.
    expect(screen.getByText(`${draw.points} 0`)).toBeInTheDocument();
    expect(confirm()).toBeEnabled();

    await userEvent.click(confirm());
    expect(onDraw.mock.calls[0]?.[0]).toHaveLength(1);
    expect(onDraw.mock.calls[0]?.[0]?.[0]?.[0]).toEqual([at(6), 30.06]);
  });

  it('keeps the drawings of the stretches not on screen as lines on the map', async () => {
    const { container } = show();
    place();
    await userEvent.click(first());

    // The line of the stretch on screen (its two ends) and the kept drawing of the one left: two.
    expect(container.querySelectorAll('path.route-drawn')).toHaveLength(2);
  });

  it('offers no choice for one stretch', () => {
    show({ ...twoBreaks, brokenStretches: [twoBreaks.brokenStretches[1]!] });
    expect(screen.queryByRole('group', { name: draw.choose })).toBeNull();
  });

  it('shows nothing when no stretch has a place to start from', () => {
    const { container } = show({ ...twoBreaks, brokenStretches: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it('states a refusal with the answer’s own sentence and keeps the points', async () => {
    show(twoBreaks, async () => ({ ok: false, message: uk.codes.TRACK_TOO_FEW_POINTS }));
    place();

    await userEvent.click(confirm());

    expect(await screen.findByText(uk.codes.TRACK_TOO_FEW_POINTS)).toBeInTheDocument();
    expect(screen.getByText(`${draw.points} 1`)).toBeInTheDocument();
  });

  it('says the map’s own sentence when the answer has none, and closing calls back', async () => {
    const onClose = vi.fn();
    show(twoBreaks, async () => ({ ok: false }), onClose);
    place();

    await userEvent.click(confirm());
    expect(await screen.findByText(draw.failed)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: draw.cancel }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a break that begins with the activity has only a finish end, and the line opens on the first point', async () => {
    const onDraw = vi.fn(async (_lines: [number, number][][]): Promise<DrawAnswer> => ({
      ok: true,
    }));
    // Positions only from record 4 on: the break is 0:00–0:04 and nothing precedes it.
    const fromTheStart: OriginalInspection = {
      ...twoBreaks,
      latitude: Array.from({ length: 10 }, (_, i) => (i >= 4 ? at(i) : null)),
      longitude: Array.from({ length: 10 }, (_, i) => (i >= 4 ? 30 + i * 0.01 : null)),
      brokenStretches: [{ kind: 'noPositions', fromSeconds: 0, toSeconds: 4 }],
    };
    show(fromTheStart, onDraw);

    expect(screen.queryByRole('button', { name: draw.startEnd })).toBeNull();
    expect(screen.getByRole('button', { name: draw.finishEnd })).toBeInTheDocument();
    place();
    await userEvent.click(confirm());

    const line = onDraw.mock.calls[0]?.[0]?.[0] ?? [];
    expect(line).toHaveLength(2);
    expect(line[1]).toEqual([at(4), 30.04]);
  });
});
