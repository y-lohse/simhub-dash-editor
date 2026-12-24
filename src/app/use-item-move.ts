import { useCallback, useMemo } from 'react';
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
import type { OnEdit } from './use-setting-edit';

export interface ItemMove {
  readonly dragging: boolean;
  /** The dragged items' position as the status line shows it; null without a drag. */
  readonly position: string | null;
  /** Starts dragging the items at `paths`, whose container `matrix` places. */
  readonly start: (paths: readonly string[], matrix: Matrix) => void;
  /** Puts the dragged items `delta` dashboard pixels from where the drag started. */
  readonly to: (delta: Point) => void;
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

interface Moving {
  readonly plan: MovePlan;
  readonly matrix: Matrix;
}

const REST: Distance = { left: 0, top: 0 };
// Shift keeps the drag to one axis.
const MODIFIERS = ['Shift'];

/** Moving items of the shown screen; `live` says whether formulas hold their items in place. */
export function useItemMove(
  dashboardPackage: DashboardPackage,
  screen: ScreenRef,
  live: boolean,
  onEdit: OnEdit,
): ItemMove {
  const { fileName, screenIndex } = screen;
  const apply = useCallback(
    (source: DashboardPackage, _start: DashboardPackage, { plan }: Moving, by: Distance) =>
      moveItems(source, fileName, screenIndex, plan, by),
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
      const { items } = current();
      // What is drawn may be a frame older than the dashboard.
      const present = paths.filter((path) => itemAtPath(items, path) !== undefined);
      return { plan: planMove(items, present, live), matrix };
    },
    [current, live],
  );
  const start = useCallback(
    (paths: readonly string[], matrix: Matrix) => {
      begin(paths, moving(paths, matrix));
    },
    [begin, moving],
  );
  const to = useCallback(
    (delta: Point) => {
      give(({ plan, matrix }) => allowed(plan, containerDistance(matrix, delta)));
    },
    [give],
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
          return { left: total.left + by.left, top: total.top + by.top };
        },
      );
      return true;
    },
    [press, moving],
  );

  const position = useMemo(
    () => (shown === null ? null : positionText({ plan: shown.data.plan, by: shown.input })),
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
