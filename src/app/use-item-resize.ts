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
import { arrowDistance } from './move-direction';
import { itemAtPath } from './problem-item';
import type { ScreenRef } from './shown-screen';
import { useEditSession } from './use-edit-session';
import type { OnEdit } from './use-setting-edit';

export interface ItemResize {
  readonly dragging: boolean;
  /** The size being dragged as the status line shows it; null without a drag. */
  readonly size: string | null;
  /** What resizing the items at `paths` changes; null when they cannot be resized. */
  readonly plan: (paths: readonly string[], drawing: Drawing) => ResizePlan | null;
  /** Starts dragging `handle` of the items at `paths`. */
  readonly start: (paths: readonly string[], drawing: Drawing, handle: Handle) => void;
  /** Puts the handle `movement` dashboard pixels from where the drag started. */
  readonly to: (movement: Point, modifiers: Modifiers) => void;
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
}

interface Input {
  /** How far the handle went, in the frame's coordinates. */
  readonly delta: Point;
  readonly modifiers: Modifiers;
}

const REST: Input = { delta: { x: 0, y: 0 }, modifiers: { keepRatio: false, fromCentre: false } };
const MODIFIERS = ['Shift', 'Alt'];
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
      begin(paths, { plan: found, handle, matrix: frameMatrix(drawing, found) });
    },
    [planFor, begin],
  );
  const to = useCallback(
    (movement: Point, modifiers: Modifiers) => {
      give(({ matrix }) => {
        const local = applyInverse({ ...matrix, e: 0, f: 0 }, movement);
        return { delta: { x: Math.round(local.x), y: Math.round(local.y) }, modifiers };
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
        () => ({ plan: found, handle: ARROW_HANDLE, matrix }),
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
  return useMemo(
    () => ({ dragging, size, plan, start, to, finish, nudge }),
    [dragging, size, plan, start, to, finish, nudge],
  );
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
