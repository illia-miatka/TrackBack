import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PencilLine } from 'lucide-react';

import type { Inspection, OriginalInspection } from './api/inspect';
import { repair as askForRepair } from './api/repair';
import type {
  RepairReport,
  TrackCoverageMode,
  TrackLengthMode,
  TrackSegmentsMode,
} from './api/repair';
import { Dropzone } from './components/Dropzone';
import { EntryMap } from './components/EntryMap';
import { HowItWorks } from './components/HowItWorks';
import { Logo } from './components/Logo';
import { SiteFooter } from './components/SiteFooter';
import { Notice } from './components/Notice';
import { PosterLine } from './components/PosterLine';
import { Step } from './components/Step';
import { TopBand } from './components/TopBand';
import { PrivacyNote } from './components/PrivacyNote';
import { drawnTrackFile, stretchesOfInspection, type Point } from './drawing';
import { duration } from './format';
import { codeText } from './errors';
import { uk } from './i18n/uk';

/**
 * The result screen is the only user of the map and the chart, which are most of the bundle, so it
 * is fetched when the first repair starts rather than with the page: the two empty zones come up
 * without them, and the answer to the repair usually arrives after they have.
 */
const loadResult = () => import('./components/Result');
const Result = lazy(() => loadResult().then((module) => ({ default: module.Result })));

/**
 * The three states of EXPERIENCE.md on one page: the two zones, the button working, and the
 * result. There is no route and no reload between them — "start again" is this component putting
 * itself back to two empty zones, because the service stores nothing and a reload would only
 * throw away the files the person already chose (AD-3).
 *
 * What the button waits for is two *accepted* files, not two chosen ones: a zone whose file the
 * service refused holds nothing the repair could use, so each zone reports acceptance and the
 * files themselves say nothing about the gate.
 *
 * Below 768 px everything is one column (DESIGN.md, Layout & Spacing) — the grids start at
 * `grid-cols-1` and widen at `md:`, so the narrow layout is the one that needs no breakpoint.
 */
export function App() {
  const [original, setOriginal] = useState<File | null>(null);
  const [originalAccepted, setOriginalAccepted] = useState(false);
  const [track, setTrack] = useState<File | null>(null);
  const [trackAccepted, setTrackAccepted] = useState(false);
  const [state, setState] = useState<RepairState>({ status: 'idle' });
  // The route's heading takes focus when the step appears, so the new question is announced.
  const routeHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (originalAccepted) routeHeading.current?.focus();
  }, [originalAccepted]);

  // What the service said about the original (Story 6.2): the map before a repair is drawn from it,
  // and offered only while there is a stretch to start drawing from and no track to use instead.
  const [originalInspection, setOriginalInspection] = useState<OriginalInspection | null>(null);
  const [entryOpen, setEntryOpen] = useState(false);
  const describeOriginal = useCallback((inspection: Inspection | null) => {
    setOriginalInspection(inspection?.role === 'original' ? inspection : null);
  }, []);
  const canDrawEntry = useMemo(
    () => originalInspection !== null && stretchesOfInspection(originalInspection).length > 0,
    [originalInspection],
  );
  // Why there is nothing to draw from, when the original is described and cannot be drawn on
  // (Story 6.3): said in words, so nobody looks for a button that is not there.
  const nothingToDraw = useMemo(
    () =>
      originalInspection === null || canDrawEntry ? null : whyNothingToDraw(originalInspection),
    [originalInspection, canDrawEntry],
  );

  // The two answers the athlete has given about this pair (AD-17, AD-27). Nothing is stored, so a
  // later answer is the same request with every earlier one repeated: a ref for the requests,
  // because the memoised handlers below must not read a stale render, and the state beside it for
  // the screen, which has to show which length was chosen.
  const [lengthMode, setLengthMode] = useState<TrackLengthMode | null>(null);
  const answered = useRef<{
    length?: TrackLengthMode;
    coverage?: TrackCoverageMode;
    // How the track the page holds is read: `separate` for stretches the athlete drew, and it has to
    // travel with the file into every later answer, or a repeat would read several stretches as one
    // line (Story 7.4).
    segments?: TrackSegmentsMode;
  }>({});
  const forgetAnswers = useCallback(() => {
    answered.current = {};
    setLengthMode(null);
  }, []);

  // The gate against a second request, and not the same thing as the disabled attribute: that one
  // only takes effect on the next render, and two clicks can land inside one. Repairing the same
  // two files twice costs the budget of the whole epic (three seconds a request) and produces a
  // second file identical to the first.
  const running = useRef(false);

  const bothChosen = originalAccepted && trackAccepted;
  const working = state.status === 'working';

  async function onRepair() {
    if (original === null || track === null || running.current) return;

    running.current = true;
    forgetAnswers();
    void loadResult();
    setState({ status: 'working' });

    // Neither mode: the conservative length is the only one a request that has asked nobody
    // anything may end on (AD-17), and the service's own answer about the track's coverage is the
    // only one it may act on unasked (AD-27). The length choice is `chooseLength` below, the coverage one
    // `confirmFragment`, and both are the same request again with one field more.
    const outcome = await askForRepair(original, track);
    running.current = false;

    setState(
      outcome.status === 'repaired'
        ? { status: 'repaired', report: outcome.report, originalName: original.name }
        : outcome,
    );
  }

  /**
   * The answer to the fragment warning (Story 5.2): the very same two files again, with the
   * coverage confirmed, because confirming is a different request and not a flag on the answer
   * already in hand (AD-3, AD-22). The new report replaces the old one, warning and gate included.
   * Answers whether the repeat arrived, which is all the result screen needs to know.
   */
  const confirmFragment = useCallback(
    () => answerCoverage('fragment'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [original, track],
  );

  /**
   * The other answer to the same question: the track is the whole route and the detector read a
   * lap for a stretch of one. The request goes again with the coverage stated, which puts the
   * repair back on the whole-track mechanism — a question with only a yes is not a question.
   */
  const useWholeRoute = useCallback(
    () => answerCoverage('whole'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [original, track],
  );

  /**
   * The drawn stretch (Story 5.4): the same repair with the points the athlete placed as the
   * track and the coverage stated as a fragment, because drawing it is the answer to the question.
   * The drawn file replaces the track the page holds, so a later answer repeats this request and
   * not the one the drawing replaced.
   */
  const drawStretch = useCallback(
    (lines: Point[][]) => answerCoverage('fragment', drawnTrackFile(lines), 'separate'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [original],
  );

  async function answerCoverage(
    coverage: TrackCoverageMode,
    replacement?: File,
    segments?: TrackSegmentsMode,
  ): Promise<CoverageAnswer> {
    const chosen = replacement ?? track;
    if (original === null || chosen === null || running.current) return { ok: false };

    running.current = true;
    // A new file brings its own reading; an answer about the file already held repeats the one it has.
    const reading = replacement === undefined ? answered.current.segments : segments;
    const outcome = await askForRepair(
      original,
      chosen,
      answered.current.length,
      coverage,
      reading,
    );
    running.current = false;

    if (outcome.status === 'repaired') {
      answered.current.coverage = coverage;
      if (replacement !== undefined) {
        answered.current.segments = reading;
        setTrack(replacement);
      }
      setState({ status: 'repaired', report: outcome.report, originalName: original.name });
      return { ok: true };
    }

    // A refusal says which answer the service could not act on, and that sentence is the
    // dictionary's (Story 2.7): telling somebody to try again is wrong advice for a 400, where
    // the same two files would meet the same code.
    return outcome.status === 'refused' ? { ok: false, code: outcome.code } : { ok: false };
  }

  /**
   * The answer to the over-long track warning (Story 3.5). Keeping the trimmed length is what the
   * service already did, so it asks nothing; every other change of length is the same two files
   * again with the length stated and the coverage already given repeated (AD-17, AD-22).
   */
  const chooseLength = useCallback(
    async (mode: TrackLengthMode): Promise<CoverageAnswer> => {
      if (mode === answered.current.length) return { ok: true };
      if (mode === 'plausible' && answered.current.length === undefined) {
        answered.current.length = mode;
        setLengthMode(mode);
        return { ok: true };
      }
      if (original === null || track === null || running.current) return { ok: false };

      running.current = true;
      const outcome = await askForRepair(
        original,
        track,
        mode,
        answered.current.coverage,
        answered.current.segments,
      );
      running.current = false;

      if (outcome.status === 'repaired') {
        answered.current.length = mode;
        setLengthMode(mode);
        setState({ status: 'repaired', report: outcome.report, originalName: original.name });
        return { ok: true };
      }
      return outcome.status === 'refused' ? { ok: false, code: outcome.code } : { ok: false };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [original, track],
  );

  const startAgain = useCallback(() => {
    setOriginal(null);
    setOriginalAccepted(false);
    setTrack(null);
    setTrackAccepted(false);
    setEntryOpen(false);
    forgetAnswers();
    setState({ status: 'idle' });
  }, [forgetAnswers]);

  // A refusal is about the two files that were sent, so it goes the moment one of them changes:
  // left standing, it would read as a verdict on the file just dropped.
  const takeOriginal = useCallback(
    (file: File | null) => {
      setOriginal(file);
      // The route was chosen for the original that just went, so it goes with it: nothing stale
      // is left behind for a step that is about to disappear (Story 8.4).
      setTrack(null);
      setTrackAccepted(false);
      setOriginalAccepted(false);
      setEntryOpen(false);
      forgetAnswers();
      setState(withoutFailure);
    },
    [forgetAnswers],
  );

  const takeTrack = useCallback(
    (file: File | null) => {
      setTrack(file);
      setEntryOpen(false);
      forgetAnswers();
      setState(withoutFailure);
    },
    [forgetAnswers],
  );

  if (state.status === 'repaired') {
    return (
      <>
        <TopBand settled />
        <main className="mx-auto w-full max-w-[1200px] px-gutter py-gutter">
          <PageHeader />
          {/* The result as a poster (Story 8.8): the tag with the file it is about, the headline. */}
          <p className="type-label mt-section text-accent">
            {uk.result.tag} · {state.originalName}
          </p>
          <h1 className="type-poster balance mt-3 max-w-[12ch] text-[40px] text-text md:text-[84px]">
            {uk.result.title}
          </h1>
          <p className="mt-gutter max-w-[52ch] text-lg text-text-muted">{uk.result.lede}</p>

          <div className="mt-section">
            <Suspense fallback={<p role="status">{uk.result.loading}</p>}>
              <Result
                report={state.report}
                originalName={state.originalName}
                texts={uk.result}
                units={uk.units}
                codes={uk.codes}
                onStartAgain={startAgain}
                onConfirmFragment={confirmFragment}
                onUseWholeRoute={useWholeRoute}
                onDrawStretch={drawStretch}
                lengthDecision={lengthMode}
                onChooseLength={chooseLength}
              />
            </Suspense>
          </div>

          <PrivacyNote texts={uk.privacy} />
        </main>
        <SiteFooter />
      </>
    );
  }

  const compact = originalAccepted;

  return (
    <>
      <TopBand />
      <main className="mx-auto w-full max-w-[1200px] px-gutter py-gutter">
        <PageHeader />

        {/* The poster (DESIGN.md): the tag, the headline and the line. Once the original is answered
          the headline stays, one compact line, so the steps rise without the name leaving the
          screen (2026-11-30). */}
        <div className={`relative ${compact ? 'mt-gutter' : 'mt-section md:min-h-[340px]'}`}>
          {!compact && (
            <PosterLine className="pointer-events-none absolute top-[-40px] right-[-40px] hidden w-[60%] max-w-[760px] md:block" />
          )}
          <p className="type-label relative text-accent">{uk.hero.tag}</p>
          <h1
            className={`type-poster balance relative mt-3 max-w-[12ch] text-text ${
              compact ? 'text-3xl md:max-w-none md:text-4xl' : 'text-5xl md:text-[104px]'
            }`}
          >
            {uk.hero.title}
          </h1>
          {!compact && (
            <p className="relative mt-gutter max-w-[44ch] text-lg text-text-muted">
              {uk.hero.lede}
            </p>
          )}
        </div>

        <div className="mt-section">
          {/* One question at a time (Story 8.4): the original first, and only it. */}
          <Step number={1} of={2} label={uk.steps.original} done={originalAccepted}>
            <Dropzone
              role="original"
              texts={uk.dropzones.original}
              inspection={uk.inspection}
              clearLabel={uk.dropzones.clear}
              retryLabel={uk.errors.retry}
              codes={uk.codes}
              file={original}
              onFileChange={takeOriginal}
              onAcceptedChange={setOriginalAccepted}
              onDescribed={describeOriginal}
            />
          </Step>

          {/* The route is asked for only once there is an original to lay it on; a step that cannot
            be answered yet is not shown at all, never as an empty box. */}
          {originalAccepted && (
            <Step ref={routeHeading} number={2} of={2} label={uk.steps.route} done={trackAccepted}>
              <Dropzone
                role="track"
                texts={uk.dropzones.track}
                inspection={uk.inspection}
                clearLabel={uk.dropzones.clear}
                retryLabel={uk.errors.retry}
                codes={uk.codes}
                file={track}
                onFileChange={takeTrack}
                onAcceptedChange={setTrackAccepted}
              />

              {/* No route file: draw the broken stretch instead (Story 6.2). The file is the usual
                way and drawing the exception, so it is a link under the zone (2026-11-30), offered
                only while there is a stretch to start from and no file is chosen. */}
              {canDrawEntry && track === null && !entryOpen && originalInspection !== null && (
                <button
                  type="button"
                  onClick={() => setEntryOpen(true)}
                  className="mt-4 flex min-h-11 items-center gap-2 text-left text-sm font-extrabold text-text underline decoration-accent decoration-2 underline-offset-4"
                >
                  <PencilLine aria-hidden="true" className="size-4 shrink-0 text-accent" />
                  <span>
                    {uk.entry.draw}{' '}
                    <span className="font-medium text-text-muted no-underline">
                      · {stretchLabel(originalInspection)}
                    </span>
                  </span>
                </button>
              )}
              {nothingToDraw !== null && track === null && (
                <p className="mt-4 max-w-[60ch] text-sm text-text-muted">
                  {uk.entry.nothingToDraw[nothingToDraw]}
                </p>
              )}
              {entryOpen && originalInspection !== null && track === null && (
                <div className="mt-gutter">
                  <EntryMap
                    inspection={originalInspection}
                    texts={uk.result.map}
                    onClose={() => setEntryOpen(false)}
                    onDraw={async (lines) => {
                      const answered = await drawStretch(lines);
                      return answered.ok || answered.code === undefined
                        ? { ok: answered.ok }
                        : { ok: false, message: codeText(uk.codes, answered.code).text };
                    }}
                  />
                </div>
              )}
            </Step>
          )}
        </div>

        <div className="mt-gutter flex flex-col items-start gap-2">
          {/* The button appears only once there is a route: a control that cannot be pressed is not
            shown (Story 8.4). While the entry map is open the repair runs from the map instead. */}
          {bothChosen && !entryOpen && (
            <button
              type="button"
              disabled={working}
              aria-busy={working}
              onClick={() => void onRepair()}
              className="type-display slant-action min-h-14 rounded-pill bg-accent px-10 py-4 text-lg text-accent-ink transition-[filter] enabled:hover:brightness-110 disabled:cursor-wait"
            >
              {working ? (
                uk.repair.working
              ) : (
                <>
                  {uk.repair.action} <span aria-hidden="true">→</span>
                </>
              )}
            </button>
          )}
          {/* A failed repair leaves the page where the files are: both zones still hold what the
            service accepted, so neither failure costs a second drop. A live region, because the
            sentence arrives seconds after the button was pressed. */}
          <div role="status" className="empty:hidden">
            {/* A 400 is a verdict on the two files that were sent, so it is not offered again from
              the same pair: the service would answer with the same code. A repair that broke one
              of our own invariants leaves as 500 with its code, and that one is worth a press —
              `SUMMARY_SERIES_MISMATCH` is not the athlete's fault and not their file's. */}
            {state.status === 'refused' && (
              <Notice
                {...codeText(uk.codes, state.code)}
                retry={
                  state.worthRepeating
                    ? { label: uk.errors.retry, onPress: () => void onRepair() }
                    : undefined
                }
              />
            )}
            {/* A request that never arrived is worth repeating, and both accepted files are still
              in their zones — so the whole fix is one press, in the same words a zone uses. */}
            {state.status === 'unreachable' && (
              <Notice
                text={uk.repair.unreachable}
                retry={{ label: uk.errors.retry, onPress: () => void onRepair() }}
              />
            )}
          </div>
        </div>

        <div className="mt-section">
          <HowItWorks title={uk.howItWorks.title} steps={uk.howItWorks.steps} />
        </div>

        <PrivacyNote texts={uk.privacy} />
      </main>
      <SiteFooter />
    </>
  );
}

/** The logo, over a hairline. The page carries no tagline: the poster headline says it. */
function PageHeader() {
  return (
    <header className="border-b border-border pb-gutter">
      <Logo />
    </header>
  );
}

/**
 * Which stretch the draw link would draw (2026-11-30): «28:17 → кінець» for one, or how many there
 * are. Seconds from the activity's start, formatted where every duration is (`format.ts`).
 */
function stretchLabel(original: OriginalInspection): string {
  const stretches = stretchesOfInspection(original);
  if (stretches.length !== 1) return `${uk.entry.stretches}: ${stretches.length}`;

  const [only] = stretches;
  const toEnd = only!.toSeconds >= original.elapsedSeconds - 1;
  return `${duration(only!.fromSeconds)} → ${toEnd ? uk.entry.toEnd : duration(only!.toSeconds)}`;
}

/**
 * Why a described original offers nothing to draw from (Story 6.3): the file has no positions at
 * all, its GPS held throughout so there is no stretch to draw, or none of its positions is trusted so
 * the line has no place on the map to start from or to meet. The service's own description decides which; the page
 * only names it.
 */
function whyNothingToDraw(original: OriginalInspection): 'noGps' | 'held' | 'noneTrusted' {
  if (!original.hasPosition) return 'noGps';
  return original.brokenStretches.length === 0 ? 'held' : 'noneTrusted';
}

/**
 * What answering the fragment question came back as: it worked, or it did not and the service
 * said why. The code travels so the screen can state the service's own sentence instead of
 * telling somebody to try again where trying again cannot help (Story 2.7).
 */
export interface CoverageAnswer {
  readonly ok: boolean;
  readonly code?: string;
}

/**
 * Where the page is. `repaired` is the only state that carries anything, and it carries the
 * Original's file name with the report: the saved file is named after it, and by then the person
 * may already have pressed "start again" on a second repair.
 */
type RepairState =
  | { readonly status: 'idle' }
  | { readonly status: 'working' }
  | {
      readonly status: 'repaired';
      readonly report: RepairReport;
      readonly originalName: string;
    }
  | {
      readonly status: 'refused';
      readonly code: string;
      /** `RepairOutcome`'s own: whether asking again could end differently (a 500 can). */
      readonly worthRepeating: boolean;
    }
  | { readonly status: 'unreachable' };

/**
 * The same state with a failed repair forgotten. A repair in flight and a result are left alone:
 * neither is a verdict on a file, and dropping a result because a zone changed would throw away
 * the file the person came for.
 */
function withoutFailure(state: RepairState): RepairState {
  return state.status === 'refused' || state.status === 'unreachable' ? { status: 'idle' } : state;
}
