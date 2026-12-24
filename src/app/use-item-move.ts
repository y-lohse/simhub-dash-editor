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
import { arrowDistance, containerDistance } from './move-direction';
import { itemAtPath } from './problem-item';
import type { ScreenRef } from './shown-screen';
import { useEditSession } from './use-edit-session';
import type { SelectionMemory } from './use-item-actions';
import type { OnEdit } from './use-setting-edit';

export interface ItemMove {
  readonly dragging: boolean;
  /** The dragged items' position as the status line shows it; null without a drag. */
  readonly position: string | null;
  /** Starts dragging the items at `paths`, whose container `matrix` places. */
  readonly start: (paths: readonly string[], matrix: Matrix) => void;
  /**
   * Puts the dragged items `delta` dashboard pixels from where the drag started; with `copying`,
   * copies of them, leaving the originals there. Returns what is dragged now, null without a drag.
   */
  readonly to: (delta: Point, copying: boolean) => Dragged | null;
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
}

interface Moving {
  readonly plan: MovePlan;
  readonly paths: readonly string[];
  readonly matrix: Matrix;
  readonly start: DashboardPackage;
  /** Made when a copy is first asked for, so that it stays the same item through the drag. */
  copy: Copy | null;
}

/** How far from the start, and the copy that goes there instead of the items themselves. */
interface Step extends Distance {
  readonly copy: Copy | null;
}

const REST: Step = { left: 0, top: 0, copy: null };
// Shift keeps the drag to one axis, Alt drags a copy.
const MODIFIERS = ['Shift', 'Alt'];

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
    (paths: readonly string[], matrix: Matrix): Moving => {
      const { source, items } = current();
      // What is drawn may be a frame older than the dashboard.
      const present = paths.filter((path) => itemAtPath(items, path) !== undefined);
      const plan = planMove(items, present, live);
      return { plan, paths: present, matrix, start: source, copy: null };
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
      data.copy = { dashboardPackage: copied, paths, plan, made };
      return data.copy;
    },
    [fileName, screenIndex, live, memory],
  );
  const start = useCallback(
    (paths: readonly string[], matrix: Matrix) => {
      begin(paths, moving(paths, matrix));
    },
    [begin, moving],
  );
  const to = useCallback(
    (delta: Point, copying: boolean): Dragged | null => {
      let originals: readonly string[] = [];
      const step = give((data) => {
        originals = data.paths;
        const copy = copying ? copyOf(data) : null;
        const by = allowed((copy ?? data).plan, containerDistance(data.matrix, delta));
        return { ...by, copy: by.left === 0 && by.top === 0 ? null : copy };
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
        () => moving(paths, matrix),
        ({ plan }, total) => {
          // A blocked direction does not build up a distance.
          const by = allowed(plan, step);
          return { left: total.left + by.left, top: total.top + by.top, copy: null };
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
  return useMemo(
    () => ({ dragging, position, start, to, finish, nudge }),
    [dragging, position, start, to, finish, nudge],
  );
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
