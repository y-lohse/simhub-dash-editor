import { useCallback, useMemo } from 'react';
import { duplicateItems } from '../model/copy-items';
import type { DashboardPackage } from '../model/dashboard';
import {
  allowed,
  movedPosition,
  moveItems,
  planMove,
  type Distance,
  type MovePlan,
} from '../model/move-items';
import type { Matrix, Point } from '../renderer/geometry';
import { arrowDistance } from './move-direction';
import type { Drawing } from './drawn-items';
import { itemAtPath } from './problem-item';
import type { ScreenRef } from './shown-screen';
import type { SnapLine } from './snap';
import { snapMove, type MoveSnap } from './snap-move';
import { commonOutline, snapTargets } from './snap-targets';
import { useEditSession } from './use-edit-session';
import type { SelectionMemory } from './use-item-actions';
import type { OnEdit } from './use-setting-edit';

export interface ItemMove {
  readonly dragging: boolean;
  /** The dragged items' position as the status line shows it; null without a drag. */
  readonly position: string | null;
  /** The lines the drag is snapped to. */
  readonly lines: readonly SnapLine[];
  /** Starts dragging the items at `paths`, whose container `matrix` places. */
  readonly start: (paths: readonly string[], matrix: Matrix, drawing: Drawing) => void;
  /**
   * Puts the dragged items `delta` dashboard pixels from where the drag started. Returns what is
   * dragged now, null without a drag.
   */
  readonly to: (delta: Point, options: DragOptions) => Dragged | null;
  /** Ends the drag, keeping the items where they are. */
  readonly finish: () => void;
  /**
   * Moves the items `length` pixels for an arrow key pressed `at` this time; false for another key.
   */
  readonly nudge: (
    paths: readonly string[],
    matrix: Matrix,
    key: string,
    length: number,
    at: number,
  ) => boolean;
}

export interface DragOptions {
  /** Drags copies of the items, leaving the originals there. */
  readonly copying: boolean;
  /** Keeps the drag to one axis of the screen. */
  readonly oneAxis: boolean;
  /** The snapping distance in dashboard pixels; null without snapping. */
  readonly reach: number | null;
}

export interface Dragged {
  readonly paths: readonly string[];
  /** Whether they are copies; there are none while a copy would lie on its original. */
  readonly copies: boolean;
}

interface Copy {
  readonly dashboardPackage: DashboardPackage;
  readonly paths: readonly string[];
  readonly plan: MovePlan;
  /** The versions with the copy in them, for undo to bring the selection back. */
  readonly made: WeakSet<DashboardPackage>;
  /** The originals, which stay, are targets of the copies. */
  readonly snap: MoveSnap | null;
}

interface Moving {
  readonly plan: MovePlan;
  readonly paths: readonly string[];
  readonly matrix: Matrix;
  readonly start: DashboardPackage;
  /** What was drawn when the drag started; null for arrow keys, which do not snap. */
  readonly drawing: Drawing | null;
  readonly snap: MoveSnap | null;
  /** Made when a copy is first asked for, so that it stays the same item through the drag. */
  copy: Copy | null;
}

/** How far from the start, and the copy that goes there instead of the items themselves. */
interface Step extends Distance {
  readonly copy: Copy | null;
  readonly lines: readonly SnapLine[];
}

const NO_LINES: readonly SnapLine[] = [];
const REST: Step = { left: 0, top: 0, copy: null, lines: NO_LINES };
// Shift keeps the drag to one axis, Alt drags a copy, Cmd/Ctrl switches snapping off.
const MODIFIERS = ['Shift', 'Alt', 'Control', 'Meta'];

/** Moving items of the shown screen; `live` says whether formulas hold their items in place. */
export function useItemMove(
  dashboardPackage: DashboardPackage,
  screen: ScreenRef,
  live: boolean,
  onEdit: OnEdit,
  memory: SelectionMemory,
): ItemMove {
  const { fileName, screenIndex } = screen;
  // From the start and not the version before, which may have a copy in it that this one has not.
  const apply = useCallback(
    (_source: DashboardPackage, start: DashboardPackage, { plan }: Moving, step: Step) => {
      if (step.left === 0 && step.top === 0) return start;
      const { copy } = step;
      if (copy === null) return moveItems(start, fileName, screenIndex, plan, step);
      const moved = moveItems(copy.dashboardPackage, fileName, screenIndex, copy.plan, step);
      copy.made.add(moved);
      return moved;
    },
    [fileName, screenIndex],
  );
  const session = useEditSession(dashboardPackage, screen, live, onEdit, {
    apply,
    rest: REST,
    modifiers: MODIFIERS,
  });
  const { shown, current, start: begin, to: give, finish, press } = session;

  const moving = useCallback(
    (paths: readonly string[], matrix: Matrix, drawing: Drawing | null): Moving => {
      const { source, items } = current();
      // What is drawn may be a frame older than the dashboard.
      const present = paths.filter((path) => itemAtPath(items, path) !== undefined);
      const plan = planMove(items, present, live);
      const snap = drawing && moveSnap(drawing, plan, true);
      return { plan, paths: present, matrix, start: source, drawing, snap, copy: null };
    },
    [current, live],
  );
  const copyOf = useCallback(
    (data: Moving): Copy => {
      if (data.copy !== null) return data.copy;
      const on = { fileName, screenIndex };
      const { dashboardPackage: copied, paths } = duplicateItems(data.start, on, data.paths);
      const file = [copied.main, ...copied.widgets].find((found) => found.fileName === fileName);
      const items = file?.dashboard.Screens?.[screenIndex]?.Items ?? [];
      const plan = planMove(items, paths, live);
      const made = new WeakSet<DashboardPackage>();
      memory.set(data.start, { screen: on, paths: data.paths, made });
      const snap = data.drawing && moveSnap(data.drawing, data.plan, false);
      data.copy = { dashboardPackage: copied, paths, plan, made, snap };
      return data.copy;
    },
    [fileName, screenIndex, live, memory],
  );
  const start = useCallback(
    (paths: readonly string[], matrix: Matrix, drawing: Drawing) => {
      begin(paths, moving(paths, matrix, drawing));
    },
    [begin, moving],
  );
  const to = useCallback(
    (delta: Point, { copying, oneAxis, reach }: DragOptions): Dragged | null => {
      let originals: readonly string[] = [];
      const step = give((data) => {
        originals = data.paths;
        const copy = copying ? copyOf(data) : null;
        const { plan, snap } = copy ?? data;
        const snapped = snapMove(snap, plan, data.matrix, delta, oneAxis, reach);
        const by = allowed(plan, snapped.distance);
        return { ...by, copy: by.left === 0 && by.top === 0 ? null : copy, lines: snapped.lines };
      });
      if (step === null) return null;
      return { paths: step.copy?.paths ?? originals, copies: step.copy !== null };
    },
    [give, copyOf],
  );
  const nudge = useCallback(
    (paths: readonly string[], matrix: Matrix, key: string, length: number, at: number) => {
      const step = arrowDistance(matrix, key, length);
      if (step === null) return false;
      press(
        paths,
        at,
        () => moving(paths, matrix, null),
        ({ plan }, total) => {
          // A blocked direction does not build up a distance.
          const by = allowed(plan, step);
          const left = total.left + by.left;
          return { left, top: total.top + by.top, copy: null, lines: NO_LINES };
        },
      );
      return true;
    },
    [press, moving],
  );

  const position = useMemo(
    () =>
      shown === null
        ? null
        : positionText({ plan: (shown.input.copy ?? shown.data).plan, by: shown.input }),
    [shown],
  );
  const dragging = shown !== null;
  const lines = shown?.input.lines ?? NO_LINES;
  return useMemo(
    () => ({ dragging, position, lines, start, to, finish, nudge }),
    [dragging, position, lines, start, to, finish, nudge],
  );
}

/** What moving the plan's items snaps with; with `leaving`, they are not targets themselves. */
function moveSnap(
  { outlines, base, guides }: Drawing,
  { movers }: MovePlan,
  leaving: boolean,
): MoveSnap | null {
  const paths = movers.map(({ path }) => path);
  const box = commonOutline(outlines, paths);
  if (box === null || base === null) return null;
  return { box, targets: snapTargets(outlines, base, leaving ? paths : [], guides) };
}

/** The top-left corner of the positions written, in the container's coordinates. */
function positionText({ plan, by }: { plan: MovePlan; by: Distance }): string {
  if (plan.movers.length === 0) return 'Nothing to move';
  const positions = plan.movers.map((mover) => movedPosition(mover, by));
  const part = (name: 'Left' | 'Top', fixed: boolean, values: number[]) =>
    fixed ? `${name} fixed` : `${name} ${String(Math.min(...values))}`;
  const lefts = positions.map(({ left }) => left);
  const tops = positions.map(({ top }) => top);
  return `${part('Left', plan.fixed.left, lefts)}, ${part('Top', plan.fixed.top, tops)}`;
}
