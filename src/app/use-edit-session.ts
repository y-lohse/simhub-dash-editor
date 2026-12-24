// What a drag on the canvas and a run of key presses share: one undo step, computed from what was
// there at its start.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DashboardPackage, Item } from '../model/dashboard';
import type { Gesture } from './history';
import { samePaths } from './item-selection';
import type { ScreenRef } from './shown-screen';
import type { OnEdit } from './use-setting-edit';

/** Key presses closer together than this are one undo step (docs/decisions/0010). */
const RUN_MS = 1000;

interface Session<Data> {
  readonly data: Data;
  readonly gesture: Gesture;
  readonly paths: readonly string[];
  readonly start: DashboardPackage;
  /** The version it started from and those it made: any other is an edit from elsewhere. */
  readonly versions: WeakSet<DashboardPackage>;
  latest: DashboardPackage;
}

export interface EditSession<Data, Input> {
  /** The running drag and what it was last given; null without a drag. */
  readonly shown: { readonly data: Data; readonly input: Input } | null;
  /** The dashboard now, and the items of its shown screen: what a new session starts from. */
  readonly current: () => { source: DashboardPackage; items: readonly Item[] };
  readonly start: (paths: readonly string[], data: Data) => void;
  /** Returns what the drag was given; null without a drag. */
  readonly to: (input: (data: Data) => Input) => Input | null;
  /** Ends the drag, keeping what it did. */
  readonly finish: () => void;
  /** One key press `at` this time: `step` adds it to what the run it goes on has so far. */
  readonly press: (
    paths: readonly string[],
    at: number,
    begin: () => Data,
    step: (data: Data, total: Input) => Input,
  ) => void;
}

export function useEditSession<Data, Input>(
  dashboardPackage: DashboardPackage,
  { fileName, screenIndex }: ScreenRef,
  live: boolean,
  onEdit: OnEdit,
  {
    apply,
    rest,
    modifiers,
  }: {
    /** `source` edited; with `rest` it changes nothing. Must be stable, like `rest`. */
    apply: (
      source: DashboardPackage,
      start: DashboardPackage,
      data: Data,
      input: Input,
    ) => DashboardPackage;
    rest: Input;
    /** The keys that act on a drag, and do not end up anywhere else during it. */
    modifiers: readonly string[];
  },
): EditSession<Data, Input> {
  const drag = useRef<Session<Data> | null>(null);
  const run = useRef<{ session: Session<Data>; total: Input; at: number } | null>(null);
  const [shown, setShown] = useState<{ data: Data; input: Input } | null>(null);
  const latest = useRef({ dashboardPackage, onEdit });
  useEffect(() => {
    latest.current = { dashboardPackage, onEdit };
  });

  const current = useCallback(() => {
    const source = latest.current.dashboardPackage;
    const file = [source.main, ...source.widgets].find((found) => found.fileName === fileName);
    return { source, items: file?.dashboard.Screens?.[screenIndex]?.Items ?? [] };
  }, [fileName, screenIndex]);
  const begin = useCallback((paths: readonly string[], data: Data): Session<Data> => {
    const source = latest.current.dashboardPackage;
    return {
      data,
      gesture: Symbol(),
      paths,
      start: source,
      versions: new WeakSet([source]),
      latest: source,
    };
  }, []);
  const write = useCallback(
    (session: Session<Data>, input: Input) => {
      // React may apply an edit twice and keep either result, so both calls must give the same one.
      const results = new WeakMap<DashboardPackage, DashboardPackage>();
      latest.current.onEdit((source) => {
        if (!session.versions.has(source)) return source;
        const edited = results.get(source) ?? apply(source, session.start, session.data, input);
        results.set(source, edited);
        session.versions.add(edited);
        session.latest = edited;
        return edited;
      }, session.gesture);
    },
    [apply],
  );

  const finish = useCallback(() => {
    drag.current = null;
    run.current = null;
    setShown(null);
  }, []);
  // Neither a drag nor a run of keys outlives the screen or mode it started in.
  useEffect(() => finish, [fileName, screenIndex, live, finish]);
  useEffect(() => {
    if (drag.current !== null && !drag.current.versions.has(dashboardPackage)) finish();
  }, [dashboardPackage, finish]);

  // While dragging, keys would change what is dragged: undo, the mode, the selection. Listens from
  // the start, ahead of the other shortcuts, so that it is there as soon as a drag is.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (drag.current === null || modifiers.includes(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key !== 'Escape') return;
      write(drag.current, rest);
      finish();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [write, finish, rest, modifiers]);

  const start = useCallback(
    (paths: readonly string[], data: Data) => {
      run.current = null;
      drag.current = begin(paths, data);
      setShown({ data, input: rest });
    },
    [begin, rest],
  );
  const to = useCallback(
    (input: (data: Data) => Input): Input | null => {
      const session = drag.current;
      if (session === null) return null;
      const next = input(session.data);
      write(session, next);
      setShown({ data: session.data, input: next });
      return next;
    },
    [write],
  );
  const press = useCallback(
    (
      paths: readonly string[],
      at: number,
      data: () => Data,
      step: (data: Data, total: Input) => Input,
    ) => {
      const last = run.current;
      const goesOn =
        last !== null &&
        at - last.at < RUN_MS &&
        last.session.latest === latest.current.dashboardPackage &&
        samePaths(last.session.paths, paths);
      const session = goesOn ? last.session : begin(paths, data());
      const total = step(session.data, goesOn ? last.total : rest);
      run.current = { session, total, at };
      write(session, total);
    },
    [begin, write, rest],
  );

  return { shown, current, start, to, finish, press };
}
