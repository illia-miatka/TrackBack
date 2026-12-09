import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { uk } from './i18n/uk';
import {
  aConfirmedFragment,
  aFragment,
  aFarTrack,
  aReport,
  anOriginal,
  aRoute,
  aTrack,
  answers,
  fitFile,
} from './test/fixtures';

/**
 * The service, stubbed: each zone asks `/api/inspect` about its own file (Story 2.5) and the
 * button asks `/api/repair` for both (Story 2.6), so the page cannot be driven without answers.
 * The role is read back out of the inspect request, which is what makes one stub serve both
 * zones. `Dropzone.test.tsx` and `Result.test.tsx` cover the states themselves; what is checked
 * here is the one place the two zones and the repair meet.
 *
 * @param repair What the repair answers, or nothing when a test must not reach it at all.
 */
function serviceDescribesEverything(
  repair?: (request: RequestInit) => Response | Promise<Response>,
) {
  const fetched = vi.fn(async (url: string, request: RequestInit) => {
    if (url === '/api/repair') {
      if (repair === undefined) throw new Error(`No repair was expected: ${url}`);
      return repair(request);
    }
    const role = (request.body as FormData).get('role');
    return answers(role === 'original' ? anOriginal : aTrack);
  });
  vi.stubGlobal('fetch', fetched);
  return fetched;
}

/** How many times the repair was asked for, whatever else the page asked about. */
function repairCalls(fetched: ReturnType<typeof serviceDescribesEverything>) {
  return fetched.mock.calls.filter(([url]) => url === '/api/repair').length;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * Picks a file through the hidden input of one zone. The zone's own button opens the native
 * picker, which jsdom cannot show, so the test does what the picker would do.
 */
async function choose(zoneLabel: string, file: File) {
  // The route's zone appears only once the original is accepted (Story 8.4), so a zone is waited for
  // rather than expected to be there already.
  const zone = (await screen.findByRole('button', { name: zoneLabel })).parentElement;
  expect(zone).not.toBeNull();
  const input = zone!.querySelector('input[type="file"]');
  expect(input).not.toBeNull();
  await userEvent.upload(input as HTMLInputElement, file);
}

describe('the empty state', () => {
  it('asks for the original only, and shows the heading and the three steps', () => {
    render(<App />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(uk.hero.title);
    expect(screen.getByText(uk.hero.tag)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: uk.dropzones.original.pick })).toBeInTheDocument();
    // One question at a time (Story 8.4): no route zone and no button before there is an original.
    expect(screen.queryByRole('button', { name: uk.dropzones.track.pick })).toBeNull();
    expect(screen.queryByRole('button', { name: uk.repair.action })).toBeNull();

    const steps = screen.getByRole('heading', { name: uk.howItWorks.title }).closest('section');
    expect(steps).not.toBeNull();
    // Scoped to the steps: the privacy note at the foot of the page is a list of its own, and
    // counting every item on the page would make this test about the page's furniture.
    expect(within(steps!).getAllByRole('listitem')).toHaveLength(uk.howItWorks.steps.length);
    for (const step of uk.howItWorks.steps) {
      expect(screen.getByRole('heading', { name: step.title })).toBeInTheDocument();
      expect(screen.getByText(step.body)).toBeInTheDocument();
    }
  });

  it('has no tagline: the green band is a line with no words and the header is the name', () => {
    const { container } = render(<App />);

    expect(document.querySelector('header')).toHaveTextContent(/^TrackBack$/);

    // The band at the top is decoration only: no words in it, and hidden from a screen reader.
    const band = container.querySelector('.bg-accent');
    expect(band).not.toBeNull();
    expect(band).toHaveAttribute('aria-hidden', 'true');
    // No words: the only glyph in it is the cross where the line breaks.
    expect(band!.textContent).toMatch(/^×?$/);
  });

  it("plays the band's story on the first screen and shows it told on the result", async () => {
    serviceDescribesEverything(() => answers(aReport()));
    const { container } = render(<App />);

    expect(container.querySelector('.band-play')).not.toBeNull();

    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    await userEvent.click(screen.getByRole('button', { name: uk.repair.action }));
    await screen.findByRole('heading', { name: uk.result.title });

    // The result is the end of the story: the same drawing, finished and standing still.
    expect(container.querySelector('.bg-accent')).not.toBeNull();
    expect(container.querySelector('.band-play')).toBeNull();
    expect(container.querySelector('.band-fix')).not.toBeNull();
  });

  it('carries the solidarity footer and, once there is a result, still does', async () => {
    serviceDescribesEverything(() => answers(aReport()));
    render(<App />);
    expect(screen.getByText(uk.solidarity.slogan)).toBeInTheDocument();

    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    await userEvent.click(screen.getByRole('button', { name: uk.repair.action }));
    await screen.findByRole('heading', { name: uk.result.title });

    expect(screen.getByText(uk.solidarity.slogan)).toBeInTheDocument();
  });

  it('names what each zone wants, so nobody has to be told which file is which', async () => {
    serviceDescribesEverything();
    render(<App />);

    expect(screen.getByText(uk.dropzones.original.title)).toBeInTheDocument();
    expect(screen.getByText(uk.dropzones.original.role)).toBeInTheDocument();
    await choose(uk.dropzones.original.pick, fitFile('Run_4k.fit'));
    expect(await screen.findByText(uk.dropzones.track.title)).toBeInTheDocument();
    expect(screen.getByText(uk.dropzones.track.role)).toBeInTheDocument();
  });
});

describe('narrow screens', () => {
  it('stacks every multi-column block below the 768 px breakpoint', () => {
    const { container } = render(<App />);

    // jsdom applies no Tailwind, so what can be checked here is the contract: a block starts
    // at one column and only widens at `md:` (= 768 px, DESIGN.md). The rendered result at
    // 375 px is checked by eye, not here.
    const grids = [...container.querySelectorAll('[class*="grid-cols"]')];
    expect(grids.length).toBeGreaterThan(0);
    for (const grid of grids) {
      expect(grid.className).toContain('grid-cols-1');
      expect(grid.className).toMatch(/\bmd:grid-cols-(\d|\[)/);
    }
  });
});

describe('the repair button', () => {
  const repair = () => screen.queryByRole('button', { name: uk.repair.action });

  it('appears only once both files are described, not merely chosen', async () => {
    serviceDescribesEverything();
    render(<App />);

    expect(repair()).toBeNull();

    await choose(uk.dropzones.original.pick, fitFile('Run_4k.fit'));
    await screen.findByText(uk.inspection.recordedDistance);
    expect(repair()).toBeNull();

    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    expect(repair()).toBeEnabled();
  });

  it('asks for no route while the original is still being described', async () => {
    // The original's answer never comes: a zone that cannot say what it holds is not chosen, and
    // the route is not asked for before there is an original to lay it on (Story 8.4).
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise<Response>(() => {})));
    render(<App />);

    await choose(uk.dropzones.original.pick, fitFile('Run_4k.fit'));

    expect(screen.getByText(uk.inspection.reading)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: uk.dropzones.track.pick })).toBeNull();
    expect(repair()).toBeNull();
  });

  it('asks for no route after a refused original', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answers({ code: 'ACTIVITY_HAS_NO_TIME' }, 400)),
    );
    render(<App />);

    await choose(uk.dropzones.original.pick, fitFile('route.gpx'));

    await screen.findByText(uk.codes.ACTIVITY_HAS_NO_TIME);
    expect(screen.queryByRole('button', { name: uk.dropzones.track.pick })).toBeNull();
    expect(repair()).toBeNull();
  });

  it('counts a refused route as no route at all', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, request: RequestInit) => {
        const role = (request.body as FormData).get('role');
        return role === 'track'
          ? answers({ code: 'TRACK_FORMAT_UNKNOWN' }, 400)
          : answers(anOriginal);
      }),
    );
    render(<App />);

    await choose(uk.dropzones.original.pick, fitFile('Run_4k.fit'));
    await choose(uk.dropzones.track.pick, fitFile('notes.txt'));

    await screen.findByText(uk.codes.TRACK_FORMAT_UNKNOWN);
    expect(repair()).toBeNull();
  });

  it('goes away when the route is emptied', async () => {
    serviceDescribesEverything();
    render(<App />);
    await choose(uk.dropzones.original.pick, fitFile('Run_4k.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    expect(repair()).toBeEnabled();

    const clears = screen.getAllByRole('button', { name: uk.dropzones.clear });
    await userEvent.click(clears[1] as HTMLElement);

    expect(repair()).toBeNull();
  });

  it('takes the route step away with the original, and leaves nothing of it behind', async () => {
    serviceDescribesEverything();
    render(<App />);
    await choose(uk.dropzones.original.pick, fitFile('Run_4k.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);

    const [clearOriginal] = screen.getAllByRole('button', { name: uk.dropzones.clear });
    await userEvent.click(clearOriginal as HTMLElement);

    expect(screen.queryByRole('button', { name: uk.dropzones.track.pick })).toBeNull();
    expect(screen.queryByText('route.gpx')).toBeNull();
    expect(repair()).toBeNull();

    // The next original starts the route step empty, not with the route chosen for the last one.
    await choose(uk.dropzones.original.pick, fitFile('Run_5k.fit'));
    await screen.findByRole('button', { name: uk.dropzones.track.pick });
    expect(screen.queryByText('route.gpx')).toBeNull();
  });

  it('announces the route step by moving focus to its heading when it appears', async () => {
    serviceDescribesEverything();
    render(<App />);
    await choose(uk.dropzones.original.pick, fitFile('Run_4k.fit'));
    await screen.findByRole('button', { name: uk.dropzones.track.pick });

    expect(document.activeElement).toHaveTextContent(uk.steps.route);
  });

  it('shows the chosen file in its own zone and nowhere else', async () => {
    serviceDescribesEverything();
    render(<App />);
    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await screen.findByText(uk.inspection.recordedDistance);

    expect(screen.getByText('Run_4k_Chabany.fit')).toBeInTheDocument();
    // The track zone still asks for a file: one choice never fills both.
    expect(screen.getAllByText(/Перетягни файл/)).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: uk.dropzones.clear })).toHaveLength(1);
    expect(screen.queryByText(uk.inspection.length)).not.toBeInTheDocument();
  });
});

describe('pressing the button', () => {
  const repair = () => screen.getByRole('button', { name: uk.repair.action });

  /** Both zones filled and described, which is the state the button waits for. */
  async function withBothFiles(fetched: ReturnType<typeof serviceDescribesEverything>) {
    render(<App />);
    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    expect(repair()).toBeEnabled();
    return fetched;
  }

  it('shows that it is working, then the result', async () => {
    let answerRepair: (answer: Response) => void = () => {};
    const fetched = serviceDescribesEverything(
      () =>
        new Promise<Response>((resolve) => {
          answerRepair = resolve;
        }),
    );
    await withBothFiles(fetched);

    await userEvent.click(repair());

    const working = screen.getByRole('button', { name: uk.repair.working });
    expect(working).toBeDisabled();
    expect(working).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('heading', { name: uk.result.title })).not.toBeInTheDocument();

    answerRepair(answers(aReport()));

    expect(await screen.findByRole('heading', { name: uk.result.title })).toBeInTheDocument();
    // The screen's own code arrives a moment after its heading, which the page owns.
    expect(await screen.findByText(uk.result.distance)).toBeInTheDocument();
    expect(screen.getByText(uk.result.time)).toBeInTheDocument();
    expect(screen.getByText(uk.result.pace)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: uk.result.download })).toBeInTheDocument();

    // The two files went in one request, each named for the role it was offered in (AD-15).
    const repairs = fetched.mock.calls.filter(([url]) => url === '/api/repair');
    expect(repairs).toHaveLength(1);
    const [, request] = repairs[0] as [string, RequestInit];
    expect(request.method).toBe('POST');
    const body = request.body as FormData;
    expect((body.get('original') as File).name).toBe('Run_4k_Chabany.fit');
    expect((body.get('track') as File).name).toBe('route.gpx');
    // No track-length mode: the conservative length is the only one nobody has to confirm (AD-17).
    expect(body.get('trackLengthMode')).toBeNull();
  });

  it('asks once however often the button is pressed', async () => {
    const fetched = serviceDescribesEverything(() => new Promise<Response>(() => {}));
    await withBothFiles(fetched);

    const button = repair();
    await userEvent.click(button);
    await userEvent.click(button);
    await userEvent.click(button);

    expect(repairCalls(fetched)).toBe(1);
  });

  it('states a refusal in the dictionary words and stays where the files are', async () => {
    // A code `FailureStatus` really answers 400 with: a fault in the files, not in the repair.
    const fetched = serviceDescribesEverything(() =>
      answers({ code: 'ACTIVITY_TOO_MANY_LAPS' }, 400),
    );
    await withBothFiles(fetched);

    await userEvent.click(repair());

    expect(await screen.findByText(uk.codes.ACTIVITY_TOO_MANY_LAPS)).toBeInTheDocument();
    // Both files are still there, and the button can be pressed again — the answer to a refusal
    // is one more press, not two more drops.
    expect(screen.queryByRole('heading', { name: uk.result.title })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: uk.dropzones.clear })).toHaveLength(2);
    expect(repair()).toBeEnabled();
  });

  it('forgets a refusal as soon as one of the files changes', async () => {
    const fetched = serviceDescribesEverything(() =>
      answers({ code: 'TRACK_FAR_FROM_ORIGINAL' }, 400),
    );
    await withBothFiles(fetched);
    await userEvent.click(repair());
    await screen.findByText(uk.codes.TRACK_FAR_FROM_ORIGINAL);

    await choose(uk.dropzones.track.pick, fitFile('another.gpx'));

    expect(screen.queryByText(uk.codes.TRACK_FAR_FROM_ORIGINAL)).not.toBeInTheDocument();
  });

  it('says the service could not be reached, rather than blaming a file', async () => {
    const fetched = serviceDescribesEverything(() => {
      throw new TypeError('Failed to fetch');
    });
    await withBothFiles(fetched);

    await userEvent.click(repair());

    expect(await screen.findByText(uk.repair.unreachable)).toBeInTheDocument();
    for (const code of Object.values(uk.codes)) {
      expect(screen.queryByText(code)).not.toBeInTheDocument();
    }
  });

  it('states a code the dictionary lacks in the generic words, keeping the code in the DOM', async () => {
    const fetched = serviceDescribesEverything(() => answers({ code: 'WHAT_IS_THIS' }, 400));
    const { container } = render(<App />);
    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);

    await userEvent.click(repair());

    expect(await screen.findByText(uk.errors.unexpected)).toBeInTheDocument();
    expect(screen.queryByText('WHAT_IS_THIS')).not.toBeInTheDocument();
    expect(container.querySelector('[data-code="WHAT_IS_THIS"]')).not.toBeNull();
    expect(repairCalls(fetched)).toBe(1);
  });

  it('offers no attempt after a 400: the same two files would be refused again', async () => {
    // `TRACK_TOO_FEW_POINTS` is a 400 in `FailureStatus`, which is what makes this test about the
    // status and not about the component's mood. `DISTANCE_SERIES_IMPLAUSIBLE` would not do: the
    // API serves that one at 500, so a fixture pairing it with 400 would pass for the wrong reason.
    const fetched = serviceDescribesEverything(() =>
      answers({ code: 'TRACK_TOO_FEW_POINTS' }, 400),
    );
    await withBothFiles(fetched);

    await userEvent.click(repair());
    await screen.findByText(uk.codes.TRACK_TOO_FEW_POINTS);

    expect(screen.queryByRole('button', { name: uk.errors.retry })).not.toBeInTheDocument();
    expect(repairCalls(fetched)).toBe(1);
  });

  it('offers the attempt when the repair failed on our side, and pressing it repairs', async () => {
    // The case the story exists for: `FailureStatus` keeps `DISTANCE_SERIES_IMPLAUSIBLE` and the
    // other broken invariants at 500 with their own code, so the person is told what happened in
    // the dictionary's words and handed the one thing they can do about it (EXPERIENCE.md).
    let asks = 0;
    const fetched = serviceDescribesEverything(() => {
      asks += 1;
      return asks === 1 ? answers({ code: 'SUMMARY_SERIES_MISMATCH' }, 500) : answers(aReport());
    });
    await withBothFiles(fetched);

    await userEvent.click(repair());

    expect(await screen.findByText(uk.codes.SUMMARY_SERIES_MISMATCH)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: uk.errors.retry }));

    expect(await screen.findByRole('heading', { name: uk.result.title })).toBeInTheDocument();
    expect(repairCalls(fetched)).toBe(2);
    const repairs = fetched.mock.calls.filter(([url]) => url === '/api/repair');
    const body = (repairs[1] as [string, RequestInit])[1].body as FormData;
    expect((body.get('original') as File).name).toBe('Run_4k_Chabany.fit');
    expect((body.get('track') as File).name).toBe('route.gpx');
  });

  it('repeats the request when the attempt beside an unreachable repair is pressed', async () => {
    // The first ask never arrives; the second answers. Both files are still in their zones, so
    // the whole fix is one press.
    let asks = 0;
    const fetched = serviceDescribesEverything(() => {
      asks += 1;
      if (asks === 1) throw new TypeError('Failed to fetch');
      return answers(aReport());
    });
    await withBothFiles(fetched);

    await userEvent.click(repair());
    await screen.findByText(uk.repair.unreachable);

    await userEvent.click(screen.getByRole('button', { name: uk.errors.retry }));

    expect(await screen.findByRole('heading', { name: uk.result.title })).toBeInTheDocument();
    expect(repairCalls(fetched)).toBe(2);

    // Both files went again, each named for its role (AD-15): a retry is the same request.
    const repairs = fetched.mock.calls.filter(([url]) => url === '/api/repair');
    const [, second] = repairs[1] as [string, RequestInit];
    const body = second.body as FormData;
    expect((body.get('original') as File).name).toBe('Run_4k_Chabany.fit');
    expect((body.get('track') as File).name).toBe('route.gpx');
  });

  it('leaves nothing to press twice while the repeated request is in flight', async () => {
    let asks = 0;
    const fetched = serviceDescribesEverything(() => {
      asks += 1;
      if (asks === 1) throw new TypeError('Failed to fetch');
      // The second ask never answers: the page has to be holding the working state, not the
      // failure, for as long as it is out.
      return new Promise<Response>(() => {});
    });
    await withBothFiles(fetched);

    await userEvent.click(repair());
    await userEvent.click(await screen.findByRole('button', { name: uk.errors.retry }));

    // The attempt goes with the sentence it belonged to, and the button says it is working —
    // which, with the guard the main button already has, is why one press is one request.
    expect(screen.queryByRole('button', { name: uk.errors.retry })).not.toBeInTheDocument();
    expect(screen.queryByText(uk.repair.unreachable)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: uk.repair.working })).toBeDisabled();
    expect(repairCalls(fetched)).toBe(2);
  });
});

describe('confirming a fragment', () => {
  const repair = () => screen.getByRole('button', { name: uk.repair.action });

  async function withBothFiles() {
    render(<App />);
    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    expect(repair()).toBeEnabled();
  }

  /**
   * The service that calls the pair a stretch of the route once, and then accepts the answer.
   * What the answer has to be is asserted inside the stub: the first ask names no coverage at
   * all, so the service decides and asks, and the second carries exactly what the pressed button
   * means (AD-27).
   */
  function asksOnceThenAccepts(expected: 'fragment' | 'whole') {
    let asks = 0;
    return serviceDescribesEverything((request) => {
      asks += 1;
      const coverage = (request.body as FormData).get('trackCoverage');
      expect(coverage).toBe(asks === 1 ? null : expected);
      // Confirming the stretch answers the question and keeps the span; calling the track the
      // whole route leaves no stretch at all.
      const accepted = expected === 'fragment' ? aReport(aConfirmedFragment) : aReport();
      return answers(asks === 1 ? aReport(aFragment) : accepted);
    });
  }

  /** Both files chosen and described, repaired once, and the result screen up at the gate. */
  async function atTheGate() {
    await withBothFiles();
    await userEvent.click(repair());
    await screen.findByRole('heading', { name: uk.result.title });
  }

  it('repeats the two files with the coverage confirmed, and then offers the file', async () => {
    const fetched = asksOnceThenAccepts('fragment');
    await atTheGate();

    // The gate: the stretch, no file, and one thing to press.
    expect(screen.getByText(uk.codes.TRACK_IS_A_FRAGMENT)).toBeInTheDocument();
    expect(screen.getByText('26:52–32:56')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: uk.result.download })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: uk.result.confirmFragment }));

    expect(await screen.findByRole('button', { name: uk.result.download })).toBeInTheDocument();
    expect(screen.queryByText(uk.codes.TRACK_IS_A_FRAGMENT)).not.toBeInTheDocument();
    expect(repairCalls(fetched)).toBe(2);

    // The question is answered and the stretch is still on the screen that offers the file
    // (Story 5.3), together with what was left alone.
    expect(screen.getByText('26:52–32:56')).toBeInTheDocument();
    expect(screen.getByText(uk.result.keptOwn)).toBeInTheDocument();

    // Both files went again, each named for its role (AD-15): nothing is stored, so confirming is
    // the same request with one field more (AD-3).
    const repairs = fetched.mock.calls.filter(([url]) => url === '/api/repair');
    const body = (repairs[1] as [string, RequestInit])[1].body as FormData;
    expect((body.get('original') as File).name).toBe('Run_4k_Chabany.fit');
    expect((body.get('track') as File).name).toBe('route.gpx');
  });

  it('repeats the two files as a whole route when the detector was wrong', async () => {
    // The other answer to the same question. A lap run twice looks like a stretch of itself, and
    // only the athlete knows; the request goes again saying so, and the repair leaves the
    // fragment mechanism altogether (AD-27).
    const fetched = asksOnceThenAccepts('whole');
    await atTheGate();

    await userEvent.click(screen.getByRole('button', { name: uk.result.rejectFragment }));

    expect(await screen.findByRole('button', { name: uk.result.download })).toBeInTheDocument();
    expect(screen.queryByText(uk.codes.TRACK_IS_A_FRAGMENT)).not.toBeInTheDocument();
    expect(screen.queryByText(uk.result.redrawn)).not.toBeInTheDocument();
    expect(repairCalls(fetched)).toBe(2);
  });

  it('keeps the gate and says so when the repeated request never arrives', async () => {
    let asks = 0;
    const fetched = serviceDescribesEverything(() => {
      asks += 1;
      if (asks === 1) return answers(aReport(aFragment));
      throw new TypeError('Failed to fetch');
    });
    await withBothFiles();

    await userEvent.click(repair());
    await screen.findByRole('heading', { name: uk.result.title });
    await userEvent.click(screen.getByRole('button', { name: uk.result.confirmFragment }));

    expect(await screen.findByText(uk.result.confirmFailed)).toBeInTheDocument();
    // The result of the first answer is untouched, and the file is still withheld: nothing was
    // confirmed, so nothing may be taken away.
    expect(screen.getByText(uk.codes.TRACK_IS_A_FRAGMENT)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: uk.result.download })).not.toBeInTheDocument();
    expect(repairCalls(fetched)).toBe(2);
  });
});

describe('two questions at once', () => {
  const repair = () => screen.getByRole('button', { name: uk.repair.action });
  const confirmFragment = () => screen.getByRole('button', { name: uk.result.confirmFragment });
  const trustTrack = () => screen.getByRole('button', { name: uk.result.longTrack.trustTrack });

  /** A repair that is both an over-long track and a fragment, so both questions are on screen. */
  const longTrack = { code: 'TRACK_LONGER_THAN_ACTIVITY', severity: 'blocking' } as const;
  const fragment = { code: 'TRACK_IS_A_FRAGMENT', severity: 'blocking' } as const;
  const both = aReport({
    ...aFragment,
    track: { lengthMeters: 7400, usedLengthMeters: 6537.4 },
    warnings: [longTrack, fragment],
  });

  /** The first repair answers at once; the next one waits until the test lets it go. */
  async function withTheSecondRepairHeld() {
    let release: (answer: Response) => void = () => {};
    const held = new Promise<Response>((resolve) => (release = resolve));
    let asked = 0;
    const fetched = serviceDescribesEverything(() => (++asked === 1 ? answers(both) : held));

    render(<App />);
    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    await userEvent.click(repair());
    await screen.findByRole('heading', { name: uk.result.title });
    return { fetched, release };
  }

  it('refuses a length answer while the fragment answer is out, and sends nothing', async () => {
    const { fetched, release } = await withTheSecondRepairHeld();
    await userEvent.click(confirmFragment());
    expect(repairCalls(fetched)).toBe(2);

    await userEvent.click(trustTrack());

    // One repair at a time: the second answer is turned away with the gate's own sentence, and
    // the service is not asked a third time (the page's `running` guard).
    expect(await screen.findByText(uk.result.longTrack.failed)).toBeInTheDocument();
    expect(repairCalls(fetched)).toBe(2);

    release(answers(aReport({ ...both, warnings: [longTrack] })));
    await waitFor(() => expect(screen.queryByText(uk.result.confirmFragment)).toBeNull());
    expect(repairCalls(fetched)).toBe(2);
  });

  it('refuses a fragment answer while the length answer is out, and sends nothing', async () => {
    const { fetched, release } = await withTheSecondRepairHeld();
    await userEvent.click(trustTrack());
    expect(repairCalls(fetched)).toBe(2);

    await userEvent.click(confirmFragment());

    expect(await screen.findByText(uk.result.confirmFailed)).toBeInTheDocument();
    expect(repairCalls(fetched)).toBe(2);

    release(answers(both));
    await waitFor(() => expect(trustTrack()).toHaveAttribute('aria-pressed', 'true'));
    expect(repairCalls(fetched)).toBe(2);
  });
});

describe('confirming a track far from the start', () => {
  const repair = () => screen.getByRole('button', { name: uk.repair.action });
  const download = () => screen.queryByRole('button', { name: uk.result.download });

  async function repairAPair() {
    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    await userEvent.click(repair());
    await screen.findByRole('heading', { name: uk.result.title });
  }

  it('asks the service nothing, and asks again for the next pair', async () => {
    const fetched = serviceDescribesEverything(() => answers(aReport(aFarTrack)));
    render(<App />);
    await repairAPair();
    expect(download()).not.toBeInTheDocument();
    const requests = () => fetched.mock.calls.filter(([url]) => url === '/api/repair').length;

    await userEvent.click(screen.getByRole('button', { name: uk.result.farTrack.confirm }));

    expect(download()).toBeEnabled();
    // The very same bytes either way: nothing to repeat (AD-3).
    expect(requests()).toBe(1);

    await userEvent.click(screen.getByRole('button', { name: uk.result.startAgain }));
    await repairAPair();

    // A confirmation answers for one pair of files, not for the next (AD-22).
    expect(download()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: uk.result.farTrack.confirm })).toBeEnabled();
  });
});

describe('deciding about a long track (Story 3.5)', () => {
  const repair = () => screen.getByRole('button', { name: uk.repair.action });
  const download = () => screen.queryByRole('button', { name: uk.result.download });
  const keep = () => screen.getByRole('button', { name: uk.result.longTrack.keepTrimmed });
  const trust = () => screen.getByRole('button', { name: uk.result.longTrack.trustTrack });

  /** The over-long track as the service answers it: trimmed by default, whole when trusted. */
  const trimmed = aReport({
    track: { lengthMeters: 7400, usedLengthMeters: 6537.4 },
    warnings: [{ code: 'TRACK_LONGER_THAN_ACTIVITY', severity: 'blocking' }],
  });
  const whole = aReport({
    ...trimmed,
    after: { ...trimmed.after, distanceMeters: 7400 },
    track: { lengthMeters: 7400, usedLengthMeters: 7400 },
  });

  /** What each request said, read back out of the form it was sent as. */
  function fieldsOf(fetched: ReturnType<typeof serviceDescribesEverything>, field: string) {
    return fetched.mock.calls
      .filter(([url]) => url === '/api/repair')
      .map(([, request]) => ((request as RequestInit).body as FormData).get(field));
  }

  function serviceTrimsUnlessTrusted() {
    return serviceDescribesEverything((request) => {
      const mode = (request.body as FormData).get('trackLengthMode');
      return answers(mode === 'full' ? whole : trimmed);
    });
  }

  async function atTheDecision() {
    render(<App />);
    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    await userEvent.click(repair());
    await screen.findByRole('heading', { name: uk.result.title });
  }

  it('withholds the file, then repeats the repair with the full length and replaces the preview', async () => {
    const fetched = serviceTrimsUnlessTrusted();
    await atTheDecision();
    expect(download()).not.toBeInTheDocument();
    expect(fieldsOf(fetched, 'trackLengthMode')).toEqual([null]);

    await userEvent.click(trust());

    expect(await screen.findByRole('button', { name: uk.result.download })).toBeEnabled();
    expect(fieldsOf(fetched, 'trackLengthMode')).toEqual([null, 'full']);
    // The whole preview is the new answer's: the distance beside the old one, and the warning still
    // on the screen, because trusting the track does not make it plausible.
    expect(screen.getByText(uk.result.distance).parentElement).toHaveTextContent(
      `${uk.result.after}: 7,40`,
    );
    expect(screen.getByText(uk.codes.TRACK_LONGER_THAN_ACTIVITY)).toBeInTheDocument();
    expect(trust()).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers the file without a second request when the trimmed length is kept', async () => {
    const fetched = serviceTrimsUnlessTrusted();
    await atTheDecision();

    await userEvent.click(keep());

    expect(await screen.findByRole('button', { name: uk.result.download })).toBeEnabled();
    expect(repairCalls(fetched)).toBe(1);
    expect(keep()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(uk.codes.TRACK_LONGER_THAN_ACTIVITY)).toBeInTheDocument();
  });

  it('repeats with the plain length when the athlete changes their mind', async () => {
    const fetched = serviceTrimsUnlessTrusted();
    await atTheDecision();

    await userEvent.click(trust());
    await screen.findByRole('button', { name: uk.result.download });
    await userEvent.click(keep());

    await waitFor(() => expect(keep()).toHaveAttribute('aria-pressed', 'true'));
    expect(fieldsOf(fetched, 'trackLengthMode')).toEqual([null, 'full', 'plausible']);
  });

  it('keeps the file withheld and says so when the repeat never arrives', async () => {
    let asks = 0;
    serviceDescribesEverything(() => {
      asks += 1;
      if (asks === 1) return answers(trimmed);
      throw new TypeError('Failed to fetch');
    });
    await atTheDecision();

    await userEvent.click(trust());

    expect(await screen.findByText(uk.result.longTrack.failed)).toBeInTheDocument();
    expect(download()).not.toBeInTheDocument();
    expect(trust()).toHaveAttribute('aria-pressed', 'false');
  });

  it('carries the length answer into a later coverage answer, and the coverage into the length one', async () => {
    // Both warnings at once is not a state the core produces, but the requests have to be right
    // whichever answer comes second: nothing is stored, so each repeat restates the other.
    const both = aReport({
      ...trimmed,
      redrawnSpans: aFragment.redrawnSpans,
      warnings: [...trimmed.warnings, ...aFragment.warnings],
    });
    const fetched = serviceDescribesEverything(() => answers(both));
    await atTheDecision();

    await userEvent.click(trust());
    await userEvent.click(screen.getByRole('button', { name: uk.result.confirmFragment }));
    await waitFor(() => expect(repairCalls(fetched)).toBe(3));
    expect(fieldsOf(fetched, 'trackLengthMode')).toEqual([null, 'full', 'full']);
    expect(fieldsOf(fetched, 'trackCoverage')).toEqual([null, null, 'fragment']);

    await userEvent.click(keep());
    await waitFor(() => expect(repairCalls(fetched)).toBe(4));
    expect(fieldsOf(fetched, 'trackLengthMode')[3]).toBe('plausible');
    expect(fieldsOf(fetched, 'trackCoverage')[3]).toBe('fragment');
  });

  it('forgets the decision when the athlete starts again', async () => {
    const fetched = serviceTrimsUnlessTrusted();
    await atTheDecision();
    await userEvent.click(trust());
    await screen.findByRole('button', { name: uk.result.download });

    await userEvent.click(screen.getByRole('button', { name: uk.result.startAgain }));
    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    await userEvent.click(repair());
    await screen.findByRole('heading', { name: uk.result.title });

    expect(fieldsOf(fetched, 'trackLengthMode')).toEqual([null, 'full', null]);
    expect(download()).not.toBeInTheDocument();
  });
});

describe('starting again', () => {
  it('returns to the first question with no result, no route step and no button', async () => {
    const fetched = serviceDescribesEverything(() => answers(aReport()));
    render(<App />);
    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    await userEvent.click(screen.getByRole('button', { name: uk.repair.action }));
    await screen.findByRole('heading', { name: uk.result.title });

    await userEvent.click(screen.getByRole('button', { name: uk.result.startAgain }));

    // The same page, not a reload: the empty state, with nothing left of either file.
    expect(screen.getByRole('heading', { name: uk.hero.title })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: uk.repair.action })).toBeNull();
    expect(screen.queryByRole('button', { name: uk.dropzones.track.pick })).toBeNull();
    expect(screen.getAllByText(/Перетягни файл/)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: uk.dropzones.clear })).not.toBeInTheDocument();
    expect(screen.queryByText('Run_4k_Chabany.fit')).not.toBeInTheDocument();

    // Nothing was asked of the service by starting again: a repair is one request (AD-3).
    await waitFor(() => expect(repairCalls(fetched)).toBe(1));
  });
});

/** jsdom's `File` has no `text()`, so the content is read the way a browser did before it had one. */
function readText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

describe('drawing the missing stretch (Story 5.4)', () => {
  const draw = uk.result.map.draw;
  const withMap = aReport(aRoute());

  async function atTheMap(repair: (request: RequestInit) => Response | Promise<Response>) {
    const fetched = serviceDescribesEverything(repair);
    render(<App />);
    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    await userEvent.click(screen.getByRole('button', { name: uk.repair.action }));
    await screen.findByRole('heading', { name: uk.result.title });
    await userEvent.click(screen.getByRole('button', { name: draw.begin }));
    // One point at the map centre, placed the way a keyboard does it.
    fireEvent.keyDown(screen.getByRole('region', { name: uk.result.map.label }), { key: 'Enter' });
    return fetched;
  }

  it('repeats the repair with the drawn line as the track and the coverage stated, with no file chosen', async () => {
    const fetched = await atTheMap(() => answers(withMap));

    await userEvent.click(screen.getByRole('button', { name: draw.confirm }));

    // The drawing ended: the toolbar is gone and the way in is back.
    expect(await screen.findByRole('button', { name: draw.begin })).toBeInTheDocument();
    const repairs = fetched.mock.calls.filter(([url]) => url === '/api/repair');
    expect(repairs).toHaveLength(2);

    const body = (repairs[1] as [string, RequestInit])[1].body as FormData;
    expect((body.get('original') as File).name).toBe('Run_4k_Chabany.fit');
    expect(body.get('trackCoverage')).toBe('fragment');
    // A drawn file is read as the stretches it holds, never as one line (Story 7.4).
    expect(body.get('trackSegments')).toBe('separate');
    const gpx = await readText(body.get('track') as File);
    // The start end of the tail, the one point drawn: two positions and nothing else.
    expect(gpx.match(/<trkpt /g)).toHaveLength(2);
    // It starts where the watch's own position ends (record 5 of the fixture), not at an arbitrary
    // end of the line: the order of the hand-off is what the repair anchors the fragment by.
    const first = /<trkpt lat="([^"]+)" lon="([^"]+)"/.exec(gpx);
    expect(Number(first?.[1])).toBeCloseTo(50.335, 6);
    expect(Number(first?.[2])).toBeCloseTo(30.385, 6);
  });

  it('answering the fragment question after a drawing repeats the drawn track, not the one it replaced', async () => {
    let asks = 0;
    const fetched = await atTheMap(() => {
      asks += 1;
      return answers(asks === 2 ? aReport({ ...aRoute(), ...aFragment }) : withMap);
    });
    await userEvent.click(screen.getByRole('button', { name: draw.confirm }));

    await userEvent.click(await screen.findByRole('button', { name: uk.result.confirmFragment }));
    await screen.findByRole('button', { name: uk.result.download });

    const repairs = fetched.mock.calls.filter(([url]) => url === '/api/repair');
    expect(repairs).toHaveLength(3);
    const body = (repairs[2] as [string, RequestInit])[1].body as FormData;
    expect((body.get('track') as File).name).toBe('drawn-stretch.gpx');
    expect(body.get('trackCoverage')).toBe('fragment');
    // The reading travels with the file into the answer, or several stretches would be one line.
    expect(body.get('trackSegments')).toBe('separate');
  });

  it('forgets how the drawn track was read when another track is chosen', async () => {
    // A real GPX from a watch has a segment for every pause: an answer about it must never inherit
    // `separate` from a drawing made before it was chosen.
    let asks = 0;
    const fetched = await atTheMap(() => {
      asks += 1;
      return answers(asks === 3 ? aReport({ ...aRoute(), ...aFragment }) : withMap);
    });
    await userEvent.click(screen.getByRole('button', { name: draw.confirm }));
    await screen.findByRole('button', { name: draw.begin });

    await userEvent.click(screen.getByRole('button', { name: uk.result.startAgain }));
    await choose(uk.dropzones.original.pick, fitFile('Run_4k_Chabany.fit'));
    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    await userEvent.click(screen.getByRole('button', { name: uk.repair.action }));
    await userEvent.click(await screen.findByRole('button', { name: uk.result.confirmFragment }));
    await waitFor(() =>
      expect(fetched.mock.calls.filter(([url]) => url === '/api/repair')).toHaveLength(4),
    );

    const repairs = fetched.mock.calls.filter(([url]) => url === '/api/repair');
    const answer = (repairs[3] as [string, RequestInit])[1].body as FormData;
    expect((answer.get('track') as File).name).toBe('route.gpx');
    expect(answer.get('trackCoverage')).toBe('fragment');
    expect(answer.get('trackSegments')).toBeNull();
  });

  it('the length answer after a drawing repeats how the drawn track is read, too', async () => {
    const overLong = aReport({
      ...aRoute(),
      track: { lengthMeters: 7400, usedLengthMeters: 6537.4 },
      warnings: [{ code: 'TRACK_LONGER_THAN_ACTIVITY', severity: 'blocking' }],
    });
    let asks = 0;
    const fetched = await atTheMap(() => {
      asks += 1;
      return answers(asks === 2 ? overLong : withMap);
    });
    await userEvent.click(screen.getByRole('button', { name: draw.confirm }));

    await userEvent.click(
      await screen.findByRole('button', { name: uk.result.longTrack.trustTrack }),
    );
    await waitFor(() =>
      expect(fetched.mock.calls.filter(([url]) => url === '/api/repair')).toHaveLength(3),
    );

    const repairs = fetched.mock.calls.filter(([url]) => url === '/api/repair');
    const body = (repairs[2] as [string, RequestInit])[1].body as FormData;
    expect(body.get('trackLengthMode')).toBe('full');
    expect((body.get('track') as File).name).toBe('drawn-stretch.gpx');
    expect(body.get('trackSegments')).toBe('separate');
  });

  it('a later answer repeats the drawn track and not the one it replaced', async () => {
    const fetched = await atTheMap(() => answers(withMap));
    await userEvent.click(screen.getByRole('button', { name: draw.confirm }));
    await screen.findByRole('button', { name: draw.begin });

    // Drawing again from the new result is a third request that still carries a drawn file.
    await userEvent.click(screen.getByRole('button', { name: draw.begin }));
    fireEvent.keyDown(screen.getByRole('region', { name: uk.result.map.label }), { key: 'Enter' });
    await userEvent.click(screen.getByRole('button', { name: draw.confirm }));
    await screen.findByRole('button', { name: draw.begin });

    const repairs = fetched.mock.calls.filter(([url]) => url === '/api/repair');
    expect(repairs).toHaveLength(3);
    const body = (repairs[2] as [string, RequestInit])[1].body as FormData;
    expect((body.get('track') as File).name).toBe('drawn-stretch.gpx');
  });

  it('a refusal keeps the drawing and states the service’s sentence', async () => {
    let asks = 0;
    await atTheMap(() => {
      asks += 1;
      return asks === 1 ? answers(withMap) : answers({ code: 'TRACK_TOO_FEW_POINTS' }, 400);
    });

    await userEvent.click(screen.getByRole('button', { name: draw.confirm }));

    expect(await screen.findByText(uk.codes.TRACK_TOO_FEW_POINTS)).toBeInTheDocument();
    expect(screen.getByText(`${draw.points} 1`)).toBeInTheDocument();
  });
});

describe('drawing the broken stretch before any repair (Story 6.2)', () => {
  const draw = uk.result.map.draw;
  const mapLabel = uk.result.map.label;
  const withMap = aReport(aRoute());

  /** The service, with the original it describes chosen by the test. */
  function serviceDescribes(
    original: typeof anOriginal,
    repair: (request: RequestInit) => Response | Promise<Response> = () => answers(withMap),
  ) {
    const fetched = vi.fn(async (url: string, request: RequestInit) => {
      if (url === '/api/repair') return repair(request);
      const role = (request.body as FormData).get('role');
      return answers(role === 'original' ? original : aTrack);
    });
    vi.stubGlobal('fetch', fetched);
    return fetched;
  }

  // The link's name is the sentence and the stretch it would draw («… · 28:17 → кінець»).
  const entryName = new RegExp(`^${uk.entry.draw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  const entryButton = () => screen.queryByRole('button', { name: entryName });

  async function withOriginalOnly(
    original = anOriginal,
    repair?: Parameters<typeof serviceDescribes>[1],
  ) {
    const fetched = serviceDescribes(original, repair);
    render(<App />);
    await choose(uk.dropzones.original.pick, fitFile('Run_5k_Chabany.fit'));
    await screen.findByText(uk.inspection.recordedDistance);
    return fetched;
  }

  it('is offered once the original is described, has a stretch to start from, and no track is chosen', async () => {
    await withOriginalOnly();
    expect(entryButton()).toBeInTheDocument();
  });

  it('is not offered before the original is described, nor with a track, nor when nothing broke', async () => {
    serviceDescribes(anOriginal);
    render(<App />);
    expect(entryButton()).toBeNull();

    await choose(uk.dropzones.original.pick, fitFile('Run_5k_Chabany.fit'));
    await screen.findByText(uk.inspection.recordedDistance);
    expect(entryButton()).toBeInTheDocument();

    await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
    await screen.findByText(uk.inspection.length);
    expect(entryButton()).toBeNull();
  });

  it('is not offered for an original whose GPS held throughout', async () => {
    await withOriginalOnly({ ...anOriginal, brokenStretches: [] });
    expect(entryButton()).toBeNull();
  });

  it('opens a map with the two ends of the stretch and closes without a trace', async () => {
    await withOriginalOnly();

    await userEvent.click(entryButton()!);
    expect(screen.getByRole('region', { name: mapLabel })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: draw.startEnd })).toBeInTheDocument();
    expect(entryButton()).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: draw.cancel }));
    expect(screen.queryByRole('region', { name: mapLabel })).toBeNull();
    expect(entryButton()).toBeInTheDocument();
  });

  it('shows no repair button while there is no route, with the map open or closed', async () => {
    await withOriginalOnly();
    expect(screen.queryByRole('button', { name: uk.repair.action })).toBeNull();

    await userEvent.click(entryButton()!);
    expect(screen.queryByRole('button', { name: uk.repair.action })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: draw.cancel }));
    expect(screen.queryByRole('button', { name: uk.repair.action })).toBeNull();
  });

  it('names the stretch the link would draw', async () => {
    await withOriginalOnly();

    // The fixture's one stretch runs from 1299 s to the activity's last second.
    expect(entryButton()).toHaveTextContent(`· 21:39 → ${uk.entry.toEnd}`);
  });

  it('repairs with the drawn line as the track and the coverage stated as a fragment', async () => {
    const fetched = await withOriginalOnly();
    await userEvent.click(entryButton()!);
    fireEvent.keyDown(screen.getByRole('region', { name: mapLabel }), { key: 'Enter' });

    await userEvent.click(screen.getByRole('button', { name: draw.confirm }));

    expect(await screen.findByRole('heading', { name: uk.result.title })).toBeInTheDocument();
    const repairs = fetched.mock.calls.filter(([url]) => url === '/api/repair');
    expect(repairs).toHaveLength(1);
    const body = (repairs[0] as [string, RequestInit])[1].body as FormData;
    expect((body.get('original') as File).name).toBe('Run_5k_Chabany.fit');
    expect((body.get('track') as File).name).toBe('drawn-stretch.gpx');
    expect(body.get('trackCoverage')).toBe('fragment');
    expect(body.get('trackSegments')).toBe('separate');

    // It starts at the last trusted position, record 1299 of the fixture, and the GPS never came
    // back, so there is no finish end: that position, and the one point drawn.
    const gpx = await readText(body.get('track') as File);
    expect(gpx.match(/<trkpt /g)).toHaveLength(2);
    const first = /<trkpt lat="([^"]+)" lon="([^"]+)"/.exec(gpx);
    expect(Number(first?.[1])).toBeCloseTo(50.33 + 1299 * 0.00001, 6);
    expect(Number(first?.[2])).toBeCloseTo(30.38 + 1299 * 0.00001, 6);
  });

  it('sends one segment for each stretch that has points, and the answers after it repeat that', async () => {
    const at = (i: number) => 50 + i * 0.01;
    const on = new Set([0, 1, 2, 4, 5, 6]);
    const twoBreaks = {
      ...anOriginal,
      recordCount: 10,
      latitude: Array.from({ length: 10 }, (_, i) => (on.has(i) ? at(i) : null)),
      longitude: Array.from({ length: 10 }, (_, i) => (on.has(i) ? 30 + i * 0.01 : null)),
      secondsFromStart: Array.from({ length: 10 }, (_, i) => i),
      brokenStretches: [
        { kind: 'noPositions' as const, fromSeconds: 2, toSeconds: 4 },
        { kind: 'froze' as const, fromSeconds: 6, toSeconds: 9 },
      ],
    };
    const fetched = await withOriginalOnly(twoBreaks);
    await userEvent.click(entryButton()!);
    fireEvent.keyDown(screen.getByRole('region', { name: mapLabel }), { key: 'Enter' });
    await userEvent.click(screen.getByRole('button', { name: `${draw.stretch} 1 · 0:02–0:04` }));
    fireEvent.keyDown(screen.getByRole('region', { name: mapLabel }), { key: 'Enter' });

    await userEvent.click(screen.getByRole('button', { name: draw.confirm }));

    expect(await screen.findByRole('heading', { name: uk.result.title })).toBeInTheDocument();
    const repairs = fetched.mock.calls.filter(([url]) => url === '/api/repair');
    const body = (repairs[0] as [string, RequestInit])[1].body as FormData;
    expect(body.get('trackSegments')).toBe('separate');
    const gpx = await readText(body.get('track') as File);
    expect(gpx.match(/<trkseg>/g)).toHaveLength(2);
  });

  it('a refusal keeps the map and its points and states the service’s sentence', async () => {
    await withOriginalOnly(anOriginal, () => answers({ code: 'TRACK_TOO_FEW_POINTS' }, 400));
    await userEvent.click(entryButton()!);
    fireEvent.keyDown(screen.getByRole('region', { name: mapLabel }), { key: 'Enter' });

    await userEvent.click(screen.getByRole('button', { name: draw.confirm }));

    expect(await screen.findByText(uk.codes.TRACK_TOO_FEW_POINTS)).toBeInTheDocument();
    expect(screen.getByText(`${draw.points} 1`)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: uk.result.title })).toBeNull();
  });

  it('goes with the original when it is cleared: no button and no sentence stay behind', async () => {
    await withOriginalOnly();
    expect(entryButton()).toBeInTheDocument();

    const [clear] = screen.getAllByRole('button', { name: uk.dropzones.clear });
    await userEvent.click(clear as HTMLElement);

    expect(entryButton()).toBeNull();
    for (const sentence of Object.values(uk.entry.nothingToDraw))
      expect(screen.queryByText(sentence)).toBeNull();
  });

  it('closes when the original is replaced, and the next one starts clean', async () => {
    await withOriginalOnly();
    await userEvent.click(entryButton()!);
    expect(screen.getByRole('region', { name: mapLabel })).toBeInTheDocument();

    await choose(uk.dropzones.original.pick, fitFile('Other.fit'));
    await screen.findByText(uk.inspection.recordedDistance);

    expect(screen.queryByRole('region', { name: mapLabel })).toBeNull();
    expect(entryButton()).toBeInTheDocument();
  });

  describe('when there is nothing to draw from (Story 6.3)', () => {
    const sentences = uk.entry.nothingToDraw;
    const noPositions = {
      ...anOriginal,
      hasPosition: false,
      latitude: anOriginal.latitude.map(() => null),
      longitude: anOriginal.longitude.map(() => null),
      brokenStretches: [],
    };
    // The file carries positions but the service trusts none of them: nothing on the map to draw
    // from or toward (a break that merely begins at 0 still has its finish: Story 6.2).
    const noneTrusted = {
      ...anOriginal,
      latitude: anOriginal.latitude.map(() => null),
      longitude: anOriginal.longitude.map(() => null),
      brokenStretches: [{ kind: 'froze' as const, fromSeconds: 0, toSeconds: 3_000 }],
    };

    it.each([
      ['an original with no position at all', noPositions, sentences.noGps],
      [
        'an original whose GPS held throughout',
        { ...anOriginal, brokenStretches: [] },
        sentences.held,
      ],
      ['an original none of whose positions is trusted', noneTrusted, sentences.noneTrusted],
    ])('says why for %s, and offers no map', async (_name, original, sentence) => {
      await withOriginalOnly(original);

      expect(screen.getByText(sentence)).toBeInTheDocument();
      expect(entryButton()).toBeNull();
    });

    it('says nothing while the original can be drawn on, or before it is described', async () => {
      serviceDescribes(anOriginal);
      render(<App />);
      for (const sentence of Object.values(sentences))
        expect(screen.queryByText(sentence)).toBeNull();

      await choose(uk.dropzones.original.pick, fitFile('Run_5k_Chabany.fit'));
      await screen.findByText(uk.inspection.recordedDistance);
      for (const sentence of Object.values(sentences))
        expect(screen.queryByText(sentence)).toBeNull();
    });

    it('goes away when a track is chosen: the route file is what the sentence asked for', async () => {
      await withOriginalOnly({ ...anOriginal, brokenStretches: [] });
      expect(screen.getByText(sentences.held)).toBeInTheDocument();

      await choose(uk.dropzones.track.pick, fitFile('route.gpx'));
      await screen.findByText(uk.inspection.length);

      expect(screen.queryByText(sentences.held)).toBeNull();
    });
  });
});
