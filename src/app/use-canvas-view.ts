import { useCallback, useMemo, useState } from 'react';
import type { Dashboard } from '../model/dashboard';
import type { Size } from '../renderer/geometry';
import { baseSize } from '../renderer/render-screen';
import { panBy, placementOf, viewOfScreen, zoomAt, zoomedOf, type ScreenView } from './canvas-view';
import type { Placement, Point } from './dashboard-point';
import { modalOpen } from './modal-open';
import { isTextField } from './text-field';
import { useKeyDown } from './use-key-down';

/** The canvas area, in CSS pixels, and the device pixels per CSS pixel. */
export interface Area extends Size {
  devicePixelRatio: number;
}

export interface CanvasView {
  /** Null until the area is measured, and for a dashboard without a base size. */
  readonly placement: Placement | null;
  readonly area: Area | null;
  /** Preview shows the fitted screen, and nothing moves it. */
  readonly preview: boolean;
  readonly setArea: (area: Area) => void;
  /** Zooms by `factor`, keeping the dashboard point under `pointer`; the centre's without one. */
  readonly zoomBy: (factor: number, pointer?: Point) => void;
  readonly actualSize: () => void;
  readonly fit: () => void;
  readonly panBy: (dx: number, dy: number) => void;
}

/** The step of the buttons and keys that zoom. */
export const ZOOM_STEP = 1.5;

/**
 * The zoom and position of the canvas, and their keyboard shortcuts. Another `screenKey` fits
 * again, except when it comes back to one it was left for while in `keep`.
 */
export function useCanvasView(
  dashboard: Dashboard | undefined,
  screenKey: string,
  keep: readonly string[],
  preview: boolean,
): CanvasView {
  const [area, setAreaState] = useState<Area | null>(null);
  const [stored, setStored] = useState<ScreenView>({
    key: screenKey,
    zoomed: null,
    kept: new Map(),
  });
  // Not in Preview, which may show another screen for a while.
  if (!preview && stored.key !== screenKey) setStored(viewOfScreen(stored, screenKey, keep));
  const zoomed = stored.key === screenKey ? stored.zoomed : null;
  const base = useMemo(() => (dashboard === undefined ? null : baseSize(dashboard)), [dashboard]);
  const placement = useMemo(
    () =>
      base === null || area === null ? null : placementOf(preview ? null : zoomed, base, area),
    [base, area, zoomed, preview],
  );

  const setArea = useCallback((next: Area) => {
    setAreaState((previous) =>
      previous?.width === next.width &&
      previous.height === next.height &&
      previous.devicePixelRatio === next.devicePixelRatio
        ? previous
        : next,
    );
  }, []);
  // An updater, as several wheel events can arrive between two renders.
  const move = useCallback(
    (next: (from: Placement, base: Size, area: Size) => Placement) => {
      if (preview || base === null || area === null) return;
      setStored((view) => {
        const from = placementOf(view.zoomed, base, area);
        // An area without room fits at scale 0, which gives no dashboard point to keep.
        if (!(from.scale > 0)) return view;
        return { ...view, zoomed: zoomedOf(next(from, base, area), area) };
      });
    },
    [preview, base, area],
  );
  const zoomTo = useCallback(
    (scale: (from: number) => number, pointer?: Point) => {
      move((from, base, area) =>
        zoomAt(
          from,
          base,
          area,
          pointer ?? { x: area.width / 2, y: area.height / 2 },
          scale(from.scale),
        ),
      );
    },
    [move],
  );
  const zoomBy = useCallback(
    (factor: number, pointer?: Point) => {
      zoomTo((from) => from * factor, pointer);
    },
    [zoomTo],
  );
  const actualSize = useCallback(() => {
    zoomTo(() => 1);
  }, [zoomTo]);
  const fit = useCallback(() => {
    if (!preview) setStored((view) => ({ ...view, zoomed: null }));
  }, [preview]);
  const pan = useCallback(
    (dx: number, dy: number) => {
      move((from, base, area) => panBy(from, base, area, dx, dy));
    },
    [move],
  );

  // Capture: a name being edited keeps its keys from the page, and the browser must still not zoom.
  useKeyDown(
    (event) => {
      // AltGr arrives as Ctrl+Alt on Windows, and types characters.
      if (event.altKey) return;
      const typing = isTextField(event.target);
      if (event.ctrlKey || event.metaKey) {
        const action = zoomShortcut(event);
        if (action === null) return;
        // Also in a text field, a dialog and Preview: the browser must not zoom the page.
        event.preventDefault();
        if (typing || modalOpen()) return;
        if (action === 'actual') actualSize();
        else zoomBy(action === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP);
      } else if (event.shiftKey && event.code === 'Digit1' && !typing && !modalOpen()) {
        // The physical key: Shift + 1 types another character on some layouts.
        event.preventDefault();
        fit();
      }
    },
    { capture: true },
  );

  return { placement, area, preview, setArea, zoomBy, actualSize, fit, panBy: pan };
}

function zoomShortcut({ key, code }: KeyboardEvent): 'in' | 'out' | 'actual' | null {
  if (key === '+' || key === '=') return 'in';
  if (key === '-') return 'out';
  // By code too: the unshifted digit row types other characters on some layouts.
  if (key === '0' || code === 'Digit0') return 'actual';
  return null;
}
