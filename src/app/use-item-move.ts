import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import type { Gesture } from './history';
import { samePaths } from './item-selection';
import { arrowDistance, containerDistance } from './move-direction';
import { itemAtPath } from './problem-item';
import type { ScreenRef } from './shown-screen';
import type { SelectionMemory } from './use-item-actions';
import type { OnEdit } from './use-setting-edit';

/** Arrow presses closer together than this are one undo step (docs/decisions/0010). */
const ARROW_RUN_MS = 1000;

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

/** One drag, or one run of arrow presses. */
interface Session {
  readonly plan: MovePlan;
  readonly gesture: Gesture;
  readonly paths: readonly string[];
  readonly matrix: Matrix;
  /** The version it started from and those it made: any other is an edit from elsewhere. */
  readonly versions: WeakSet<DashboardPackage>;
  readonly start: DashboardPackage;
  latest: DashboardPackage;
  /** Made when a copy is first asked for, so that it stays the same item through the drag. */
  copy: {
    readonly dashboardPackage: DashboardPackage;
    readonly paths: readonly string[];
    readonly plan: MovePlan;
  } | null;
}

/** Moving items of the shown screen; `live` says whether formulas hold their items in place. */
export function useItemMove(
  dashboardPackage: DashboardPackage,
  { fileName, screenIndex }: ScreenRef,
  live: boolean,
  onEdit: OnEdit,
  memory: SelectionMemory,
): ItemMove {
  const drag = useRef<Session | null>(null);
  const run = useRef<{ session: Session; total: Distance; at: number } | null>(null);
  const [shown, setShown] = useState<{ plan: MovePlan; by: Distance } | null>(null);
  const current = useRef({ dashboardPackage, onEdit });
  useEffect(() => {
    current.current = { dashboardPackage, onEdit };
  });

  const begin = useCallback(
    (paths: readonly string[], matrix: Matrix): Session => {
      const source = current.current.dashboardPackage;
      const file = [source.main, ...source.widgets].find((found) => found.fileName === fileName);
      const items = file?.dashboard.Screens?.[screenIndex]?.Items ?? [];
      // What is drawn may be a frame older than the dashboard.
      const present = paths.filter((path) => itemAtPath(items, path) !== undefined);
      return {
        plan: planMove(items, present, live),
        gesture: Symbol(),
        paths,
        matrix,
        versions: new WeakSet([source]),
        start: source,
        latest: source,
        copy: null,
      };
    },
    [fileName, screenIndex, live],
  );
  const write = useCallback(
    (session: Session, distance: Distance, copy: Session['copy'] = null) => {
      // Both values are absolute, so the start version with them is the whole drag.
      const base = copy?.dashboardPackage ?? session.start;
      const moved =
        distance.left === 0 && distance.top === 0
          ? session.start
          : moveItems(base, fileName, screenIndex, copy?.plan ?? session.plan, distance);
      session.versions.add(moved);
      session.latest = moved;
      current.current.onEdit(
        (source) => (session.versions.has(source) ? moved : source),
        session.gesture,
      );
    },
    [fileName, screenIndex],
  );
  const copyFor = useCallback(
    (session: Session): NonNullable<Session['copy']> => {
      if (session.copy !== null) return session.copy;
      const screen = { fileName, screenIndex };
      const { dashboardPackage: copied, paths } = duplicateItems(
        session.start,
        screen,
        session.paths,
      );
      const file = [copied.main, ...copied.widgets].find((found) => found.fileName === fileName);
      const items = file?.dashboard.Screens?.[screenIndex]?.Items ?? [];
      memory.set(session.start, { screen, paths: session.paths, made: session.versions });
      session.copy = { dashboardPackage: copied, paths, plan: planMove(items, paths, live) };
      return session.copy;
    },
    [fileName, screenIndex, live, memory],
  );

  const finish = useCallback(() => {
    drag.current = null;
    run.current = null;
    setShown(null);
  }, []);
  // Neither a drag nor a run of arrows outlives the screen or mode it started in.
  useEffect(() => finish, [fileName, screenIndex, live, finish]);
  useEffect(() => {
    if (drag.current !== null && !drag.current.versions.has(dashboardPackage)) finish();
  }, [dashboardPackage, finish]);

  // While dragging, keys would change what is dragged: undo, the mode, the selection. Listens from
  // the start, ahead of the other shortcuts, so that it is there as soon as a drag is.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Shift keeps the drag to one axis.
      if (drag.current === null || event.key === 'Shift') return;
      // Alt drags a copy; alone it would also open the browser's menu.
      event.preventDefault();
      if (event.key === 'Alt') return;
      event.stopImmediatePropagation();
      if (event.key !== 'Escape') return;
      write(drag.current, { left: 0, top: 0 });
      finish();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [write, finish]);

  const start = useCallback(
    (paths: readonly string[], matrix: Matrix) => {
      run.current = null;
      const session = begin(paths, matrix);
      drag.current = session;
      setShown({ plan: session.plan, by: { left: 0, top: 0 } });
    },
    [begin],
  );
  const to = useCallback(
    (delta: Point, copying: boolean): Dragged | null => {
      const session = drag.current;
      if (session === null) return null;
      const copy = copying ? copyFor(session) : null;
      const plan = copy?.plan ?? session.plan;
      const by = allowed(plan, containerDistance(session.matrix, delta));
      const copies = copy !== null && (by.left !== 0 || by.top !== 0);
      write(session, by, copies ? copy : null);
      setShown({ plan, by });
      return { paths: copies ? copy.paths : session.paths, copies };
    },
    [write, copyFor],
  );
  const nudge = useCallback(
    (paths: readonly string[], matrix: Matrix, key: string, length: number, at: number) => {
      const step = arrowDistance(matrix, key, length);
      if (step === null) return false;
      const last = run.current;
      const goesOn =
        last !== null &&
        at - last.at < ARROW_RUN_MS &&
        last.session.latest === current.current.dashboardPackage &&
        samePaths(last.session.paths, paths);
      const session = goesOn ? last.session : begin(paths, matrix);
      const total = goesOn ? last.total : { left: 0, top: 0 };
      // A blocked direction does not build up a distance.
      const by = allowed(session.plan, step);
      const next = { left: total.left + by.left, top: total.top + by.top };
      run.current = { session, total: next, at };
      write(session, next);
      return true;
    },
    [begin, write],
  );

  const position = useMemo(() => (shown === null ? null : positionText(shown)), [shown]);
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
