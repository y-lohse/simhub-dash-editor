import { useEffect, useRef, useState } from 'react';
import { computeScreen, type TestValues } from '../live/compute-screen';
import type { LiveState } from '../live/live-state';
import type { DashboardFile, DashboardPackage, Screen } from '../model/dashboard';
import {
  createFrameThrottle,
  liveSession,
  nextShownFrame,
  type LiveSession,
  type ShownFrame,
} from './live-loop';
import { sameVariableGroups, variableGroups, type VariableGroup } from './variable-display';

/** How often the shown variable values and `onSample` follow the live loop, which computes at 60 Hz. */
const VARIABLES_INTERVAL_MS = 100;

export interface LiveView {
  /** Null until the first frame of the screen. */
  readonly frame: ShownFrame | null;
  /** The frame's variables, at most ten times a second; null until the first frame. */
  readonly variables: readonly VariableGroup[] | null;
}

/**
 * Computes `screen` (one of `file`'s screens) at 60 Hz while the page is visible, with the test
 * values `testValuesAt` gives for the frame's wall-clock time. Re-renders only when the shown frame
 * or the shown variables change. `onSample` gets the live state after a frame ten times a second.
 */
export function useLiveScreen(
  dashboardPackage: DashboardPackage,
  file: DashboardFile | undefined,
  screen: Screen | undefined,
  testValuesAt: (wallClock: Date) => TestValues,
  onSample: (state: LiveState) => void,
): LiveView {
  const session = useRef<LiveSession | null>(null);
  const [shown, setShown] = useState<{ source: Screen; frame: ShownFrame } | null>(null);
  const [variables, setVariables] = useState<{
    source: Screen;
    groups: readonly VariableGroup[];
  } | null>(null);
  // Read by the running loop, so that a changed value doesn't restart it.
  const currentTestValuesAt = useRef(testValuesAt);
  useEffect(() => {
    currentTestValuesAt.current = testValuesAt;
  }, [testValuesAt]);
  const currentOnSample = useRef(onSample);
  useEffect(() => {
    currentOnSample.current = onSample;
  }, [onSample]);

  useEffect(() => {
    if (file === undefined || screen === undefined) return;
    session.current = liveSession(session.current, dashboardPackage);
    const { state } = session.current;
    const due = createFrameThrottle();
    let last: ShownFrame | null = null;
    let lastGroups: readonly VariableGroup[] | null = null;
    let groupsAtMs = -Infinity;
    let handle: number | null = null;

    const tick = (nowMs: number) => {
      handle = requestAnimationFrame(tick);
      if (!due(nowMs)) return;
      const computed = computeScreen(
        file,
        screen,
        dashboardPackage.widgets,
        currentTestValuesAt.current(new Date()),
        { nowMs, random: Math.random },
        state,
      );
      if (nowMs - groupsAtMs >= VARIABLES_INTERVAL_MS) {
        groupsAtMs = nowMs;
        currentOnSample.current(state);
        const groups = variableGroups(file.fileName, computed.variables);
        if (lastGroups === null || !sameVariableGroups(lastGroups, groups)) {
          lastGroups = groups;
          setVariables({ source: screen, groups });
        }
      }
      const next = nextShownFrame(last, computed);
      if (next === last) return;
      last = next;
      setShown({ source: screen, frame: next });
    };
    const start = () => {
      if (handle === null && document.visibilityState === 'visible') {
        handle = requestAnimationFrame(tick);
      }
    };
    const stop = () => {
      if (handle !== null) cancelAnimationFrame(handle);
      handle = null;
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') start();
      else stop();
    };

    start();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [dashboardPackage, file, screen]);

  return {
    frame: shown !== null && shown.source === screen ? shown.frame : null,
    variables: variables !== null && variables.source === screen ? variables.groups : null,
  };
}
