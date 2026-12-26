import { useCallback, useMemo } from 'react';
import type { DashboardPackage } from '../model/dashboard';
import {
  changesFreeOnly,
  planResize,
  resize,
  resizeItems,
  type Handle,
  type Modifiers,
  type ResizePlan,
} from '../model/resize-items';
import { applyInverse, IDENTITY, type Matrix, type Point } from '../renderer/geometry';
import { drawnItem, frameMatrix, type Drawing } from './drawn-items';
import { arrowDistance, containerMatrix } from './move-direction';
import { itemAtPath } from './problem-item';
import type { ScreenRef } from './shown-screen';
import type { SnapLine } from './snap';
import { snapResize, type ResizeSnap } from './snap-resize';
import { shiftedByResize, snapTargets } from './snap-targets';
import { useEditSession } from './use-edit-session';
import type { OnEdit } from './use-setting-edit';

export interface ItemResize {
  readonly dragging: boolean;
  /** The size being dragged as the status line shows it; null without a drag. */
  readonly size: string | null;
  /** What resizing the items at `paths` changes; null when they cannot be resized. */
  readonly plan: (paths: readonly string[], drawing: Drawing) => ResizePlan | null;
  /** The lines the drag is snapped to. */
  readonly lines: readonly SnapLine[];
  /** Starts dragging `handle` of the items at `paths`. */
  readonly start: (paths: readonly string[], drawing: Drawing, handle: Handle) => void;
  /**
   * Puts the handle `movement` dashboard pixels from where the drag started; `reach` is the
   * snapping distance in dashboard pixels, null without snapping.
   */
  readonly to: (movement: Point, modifiers: Modifiers, reach: number | null) => void;
  /** Ends the drag, keeping the items as they are. */
  readonly finish: () => void;
  /**
   * Resizes the items `length` pixels for an arrow key pressed `at` this time; false for another
   * key.
   */
  readonly nudge: (
    paths: readonly string[],
    drawing: Drawing,
    key: string,
    length: number,
    at: number,
  ) => boolean;
}

interface Resizing {
  readonly plan: ResizePlan;
  readonly handle: Handle;
  /** From the plan's frame to the dashboard. */
  readonly matrix: Matrix;
  /** Null for arrow keys, which do not snap. */
  readonly snap: ResizeSnap | null;
}

interface Input {
  /** How far the handle went, in the frame's coordinates. */
  readonly delta: Point;
  readonly modifiers: Modifiers;
  readonly lines: readonly SnapLine[];
}

const NO_LINES: readonly SnapLine[] = [];
const REST: Input = {
  delta: { x: 0, y: 0 },
  modifiers: { keepRatio: false, fromCentre: false },
  lines: NO_LINES,
};
// Cmd/Ctrl switches snapping off during the drag.
const MODIFIERS = ['Shift', 'Alt', 'Control', 'Meta'];
/** The arrows drag this corner, so the top-left one stays. */
const ARROW_HANDLE: Handle = { x: 1, y: 1 };

/** Resizing items of the shown screen; `live` says whether formulas hold their values. */
export function useItemResize(
  dashboardPackage: DashboardPackage,
  screen: ScreenRef,
  live: boolean,
  onEdit: OnEdit,
): ItemResize {
  const { fileName, screenIndex } = screen;
  const apply = useCallback(
    (
      _source: DashboardPackage,
      start: DashboardPackage,
      { plan, handle }: Resizing,
      { delta, modifiers }: Input,
    ) => resizeItems(start, fileName, screenIndex, plan, resize(plan, handle, delta, modifiers)),
    [fileName, screenIndex],
  );
  const session = useEditSession(dashboardPackage, screen, live, onEdit, {
    apply,
    rest: REST,
    modifiers: MODIFIERS,
  });
  const { shown, current, start: begin, to: give, finish, press } = session;

  const planFor = useCallback(
    (paths: readonly string[], drawing: Drawing, items = current().items) => {
      // What is drawn may be a frame older than the dashboard.
      const present = paths.filter((path) => itemAtPath(items, path) !== undefined);
      return planResize(items, present, (path) => drawnItem(drawing, path), live);
    },
    [current, live],
  );
  // While rendering, the dashboard to plan with is the one passed in.
  const plan = useCallback(
    (paths: readonly string[], drawing: Drawing) => {
      const file = [dashboardPackage.main, ...dashboardPackage.widgets].find(
        (found) => found.fileName === fileName,
      );
      return planFor(paths, drawing, file?.dashboard.Screens?.[screenIndex]?.Items ?? []);
    },
    [dashboardPackage, fileName, screenIndex, planFor],
  );
  const start = useCallback(
    (paths: readonly string[], drawing: Drawing, handle: Handle) => {
      const found = planFor(paths, drawing);
      if (found === null) return;
      const snap = resizeSnap(drawing, found);
      begin(paths, { plan: found, handle, matrix: frameMatrix(drawing, found), snap });
    },
    [planFor, begin],
  );
  const to = useCallback(
    (movement: Point, modifiers: Modifiers, reach: number | null) => {
      give(({ plan: started, handle, matrix, snap }) => {
        const local = applyInverse({ ...matrix, e: 0, f: 0 }, movement);
        return { ...snapResize(snap, started, handle, local, modifiers, reach), modifiers };
      });
    },
    [give],
  );
  const nudge = useCallback(
    (paths: readonly string[], drawing: Drawing, key: string, length: number, at: number) => {
      // Which of the frame's axes is closest to the arrow; Right and Down grow, whatever the turn.
      if (arrowDistance(IDENTITY, key, 1) === null) return false;
      const found = planFor(paths, drawing);
      if (found === null) return true;
      const matrix = frameMatrix(drawing, found);
      const along = arrowDistance(matrix, key, 1);
      const grow = key === 'ArrowRight' || key === 'ArrowDown' ? length : -length;
      press(
        paths,
        at,
        () => ({ plan: found, handle: ARROW_HANDLE, matrix, snap: null }),
        ({ plan: started }, total) => {
          const next = nudged(started, total.delta, along?.left === 0 ? 'y' : 'x', grow);
          return changesFreeOnly(started, ARROW_HANDLE, next, REST.modifiers)
            ? { ...REST, delta: next }
            : total;
        },
      );
      return true;
    },
    [planFor, press],
  );

  const size = useMemo(() => (shown === null ? null : sizeText(shown.data, shown.input)), [shown]);
  const dragging = shown !== null;
  const lines = shown?.input.lines ?? NO_LINES;
  return useMemo(
    () => ({ dragging, size, lines, plan, start, to, finish, nudge }),
    [dragging, size, lines, plan, start, to, finish, nudge],
  );
}

/** What resizing by the plan snaps with. */
function resizeSnap(
  { items, outlines, base, guides }: Drawing,
  { targets: [first, ...others] }: ResizePlan,
): ResizeSnap | null {
  if (first === undefined || base === null) return null;
  const paths = [first, ...others].map(({ path }) => path);
  const excluded = [...paths, ...shiftedByResize(items, paths)];
  return {
    targets: snapTargets(outlines, base, excluded, guides),
    container: containerMatrix(outlines, items, first.path),
  };
}

/** The run's distance with `by` more along `axis`; never past a size of 1 px, where it would stick. */
function nudged({ frame, single, targets }: ResizePlan, from: Point, axis: 'x' | 'y', by: number) {
  const { width, height } = frame.box;
  let { x, y } = from;
  // An image with automatic size has one distance, in the direction pressed last.
  if (single && targets[0]?.image === true) {
    if (axis === 'x') [x, y] = [x + (y * width) / height, 0];
    else [x, y] = [0, y + (x * height) / width];
  }
  if (axis === 'x') x = Math.max(1 - width, x + by);
  else y = Math.max(1 - height, y + by);
  return { x, y };
}

function sizeText({ plan, handle }: Resizing, { delta, modifiers }: Input): string {
  const { size, applied } = resize(plan, handle, delta, modifiers);
  const ignored = [
    ...(modifiers.keepRatio && !applied.keepRatio ? ['Shift'] : []),
    ...(modifiers.fromCentre && !applied.fromCentre ? ['Alt/Option'] : []),
  ];
  const why = ignored.map((key) => `. ${key} does nothing here: a value it needs is blocked`);
  return `Width ${String(Math.round(size.width))}, Height ${String(Math.round(size.height))}${why.join('')}`;
}
