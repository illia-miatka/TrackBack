import { useMemo, useState } from 'react';
import { latLngBounds } from 'leaflet';
import { AttributionControl, MapContainer, Polyline, TileLayer, ZoomControl } from 'react-leaflet';

import type { OriginalInspection } from '../api/inspect';
import { drawnLine, longestStretch, stretchesOfInspection } from '../drawing';
import {
  FitBounds,
  Labelled,
  Pin,
  originalSegments,
  pins,
  tileUrl,
  type MapTexts,
} from './RouteMap';
import {
  DrawingLayer,
  DrawingToolbar,
  StretchChooser,
  useStretchDrawings,
  type DrawAnswer,
} from './StretchDrawing';

/**
 * The map before any repair (Story 6.2): the original's own trusted positions, the two ends of the
 * broken stretch, and the drawing of Story 5.4 on top. Drawing is the whole point of the screen, so
 * it is always on; confirming hands the line to the page, which repeats nothing and asks nothing
 * more of the athlete — drawing the stretch was the answer to the question Story 5.2 asks.
 *
 * Everything on it is the service's answer about the file (AD-28): the page only finds the records
 * the breaks name, and draws what it was sent.
 */
export function EntryMap({
  inspection,
  texts,
  onDraw,
  onClose,
}: {
  readonly inspection: OriginalInspection;
  readonly texts: MapTexts;
  /** One line for each stretch that has points, in the order the stretches are run (Story 7.4). */
  readonly onDraw: (lines: [number, number][][]) => Promise<DrawAnswer>;
  readonly onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const drawings = useStretchDrawings();

  const stretches = useMemo(() => stretchesOfInspection(inspection), [inspection]);
  const segments = useMemo(
    () => originalSegments(inspection.latitude, inspection.longitude),
    [inspection],
  );
  const bounds = useMemo(() => latLngBounds(segments.flat()), [segments]);

  if (stretches.length === 0 || segments.length === 0) return null;

  const index = chosen !== null && chosen < stretches.length ? chosen : longestStretch(stretches);
  const ends = stretches[index]?.ends;
  if (ends === undefined) return null;
  const history = drawings.historyOf(index);
  const dispatch = drawings.dispatchFor(index);
  const line = drawnLine(ends, history.present);

  // Every stretch with points is one line of the request, in the order they are run; the ones the
  // athlete left alone are left to the watch (Story 7.4).
  const lines = drawings.drawn.flatMap((i) => {
    const stretch = stretches[i];
    return stretch === undefined ? [] : [drawnLine(stretch.ends, drawings.pointsOf(i))];
  });

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const answer = await onDraw(lines);
    setBusy(false);
    if (!answer.ok) setMessage(answer.message ?? texts.draw.failed);
  }

  return (
    <section className="min-w-0">
      {stretches.length > 1 && (
        <StretchChooser
          texts={texts.draw}
          stretches={stretches}
          chosen={index}
          counts={stretches.map((_, i) => drawings.pointsOf(i).length)}
          onChoose={setChosen}
        />
      )}
      <div className="relative isolate mt-2">
        <MapContainer
          bounds={bounds}
          boundsOptions={{ padding: [24, 24] }}
          zoomControl={false}
          attributionControl={false}
          className="h-80 w-full rounded-lg border border-border md:h-105"
        >
          <Labelled label={texts.label} />
          <FitBounds bounds={bounds} />
          <TileLayer url={tileUrl} maxZoom={19} attribution={texts.attribution} />
          <ZoomControl zoomInTitle={texts.zoomIn} zoomOutTitle={texts.zoomOut} />
          <AttributionControl prefix={false} />

          {segments.map((positions, i) => (
            <Polyline key={i} positions={positions} className="route-original" />
          ))}
          {ends.start !== undefined && (
            <Pin position={[...ends.start]} icon={pins.end} label={texts.draw.startEnd} />
          )}
          {ends.finish !== undefined && (
            <Pin position={[...ends.finish]} icon={pins.end} label={texts.draw.finishEnd} />
          )}
          {/* The drawings of the stretches not on screen stay on the map, as lines without points. */}
          {stretches.map(
            (stretch, i) =>
              i !== index &&
              drawings.pointsOf(i).length > 0 && (
                <Polyline
                  key={stretch.fromSeconds}
                  positions={drawnLine(stretch.ends, drawings.pointsOf(i))}
                  className="route-drawn"
                />
              ),
          )}
          <DrawingLayer line={line} points={history.present} dispatch={dispatch} />
        </MapContainer>
        <div aria-hidden="true" className="route-crosshair" />
      </div>

      <DrawingToolbar
        texts={texts.draw}
        history={history}
        dispatch={dispatch}
        busy={busy}
        message={message}
        confirmable={drawings.drawn.length > 0}
        onConfirm={() => void confirm()}
        onCancel={onClose}
      />
    </section>
  );
}
