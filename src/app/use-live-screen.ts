import { useEffect, useRef, useState } from 'react';
import { computeDashboardFrame, type LiveLayers } from '../live/compute-frame';
import type { TestValues } from '../live/compute-screen';
import type { GameState } from '../live/screen-choice';
import type { DashboardPackage } from '../model/dashboard';
import type { LiveState } from '../live/live-state';
import {
  createFrameThrottle,
  liveSession,
  nextShownFrame,
  nextShownLayers,
  type LiveSession,
  type ShownFrame,
} from './live-loop';
import { nextAutoChoice, sameScreen, type AutoChoice, type ScreenRef } from './shown-screen';
import {
  sameVariableGroups,
  variableGroups,
  withLayerVariables,
  type VariableGroup,
} from './variable-display';

/** How often the shown variable values and `onSample` follow the live loop, which computes at 60 Hz. */
const VARIABLES_INTERVAL_MS = 100;

export interface LiveView {
  /** Null until the first frame. */
  readonly frame: ShownFrame | null;
  /** The screen `frame` shows; null until the first frame. */
  readonly shown: ScreenRef | null;
  /** The layer screens drawn with `frame`; null until the first frame. */
  readonly layers: LiveLayers | null;
  /** The frame's variables, at most ten times a second; null until the first frame. */
  readonly variables: readonly VariableGroup[] | null;
  /** The main file's automatic screen choice; null until the first frame. */
  readonly choice: AutoChoice | null;
}

/** A value the loop set, with the dashboard it belongs to. */
interface Owned<T> {
  readonly owner: DashboardPackage;
  readonly value: T;
}

/**
 * Computes the package at 60 Hz while the page is visible: the screen `pick` (chosen by hand), or
 * with null the one the main file chooses for `gameState`, with the test values `testValuesAt`
 * gives for the frame's wall-clock time. Re-renders only when the shown frame, the automatic
 * choice or the shown variables change.
 * `onSample` gets the live state after a frame ten times a second.
 */
export function useLiveScreen(
  dashboardPackage: DashboardPackage,
  pick: ScreenRef | null,
  gameState: GameState,
  testValuesAt: (wallClock: Date) => TestValues,
  onSample: (state: LiveState) => void,
): LiveView {
  const session = useRef<LiveSession | null>(null);
  const [shown, setShown] = useState<Owned<{
    ref: ScreenRef;
    frame: ShownFrame;
    layers: LiveLayers;
  }> | null>(null);
  const [choice, setChoice] = useState<Owned<AutoChoice> | null>(null);
  const [variables, setVariables] = useState<Owned<readonly VariableGroup[]> | null>(null);
  // Read by the running loop, so that a changed value doesn't restart it.
  const current = useRef({ testValuesAt, pick, gameState });
  useEffect(() => {
    current.current = { testValuesAt, pick, gameState };
  }, [testValuesAt, pick, gameState]);
  const currentOnSample = useRef(onSample);
  useEffect(() => {
    currentOnSample.current = onSample;
  }, [onSample]);

  useEffect(() => {
    session.current = liveSession(session.current, dashboardPackage);
    const { state } = session.current;
    const { main, widgets } = dashboardPackage;
    const owner = dashboardPackage;
    let last: ShownFrame | null = null;
    let lastLayers: LiveLayers | null = null;
    let lastRef: ScreenRef | null = null;
    let lastChoice: AutoChoice | null = null;
    let lastGroups: readonly VariableGroup[] | null = null;
    let groupsAtMs = -Infinity;
    let handle: number | null = null;
    const due = createFrameThrottle();

    const tick = (nowMs: number) => {
      handle = requestAnimationFrame(tick);
      if (!due(nowMs)) return;
      const { testValuesAt: valuesAt, pick: picked, gameState: game } = current.current;
      const pickedFile = [main, ...widgets].find((file) => file.fileName === picked?.fileName);
      const computed = computeDashboardFrame(
        main,
        widgets,
        game,
        picked === null || pickedFile === undefined
          ? null
          : { file: pickedFile, screenIndex: picked.screenIndex },
        valuesAt(new Date()),
        { nowMs, random: Math.random },
        state,
      );
      const nextChoice = nextAutoChoice(lastChoice, computed.choice);
      if (nextChoice !== lastChoice) {
        lastChoice = nextChoice;
        setChoice({ owner, value: nextChoice });
      }
      if (computed.shown === null || computed.live === null) return;
      const ref = {
        fileName: computed.shown.file.fileName,
        screenIndex: computed.shown.screenIndex,
      };
      const moved = !sameScreen(lastRef, ref);
      if (moved || nowMs - groupsAtMs >= VARIABLES_INTERVAL_MS) {
        groupsAtMs = nowMs;
        currentOnSample.current(state);
        const groups = variableGroups(
          ref.fileName,
          withLayerVariables(computed.live.variables, computed.layers),
        );
        if (lastGroups === null || !sameVariableGroups(lastGroups, groups)) {
          lastGroups = groups;
          setVariables({ owner, value: groups });
        }
      }
      const next = nextShownFrame(last, computed.live);
      const nextLayers = nextShownLayers(lastLayers, computed.layers);
      if (next === last && nextLayers === lastLayers && !moved) return;
      last = next;
      lastLayers = nextLayers;
      lastRef = ref;
      setShown({ owner, value: { ref, frame: next, layers: nextLayers } });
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
  }, [dashboardPackage]);

  const own = <T>(owned: Owned<T> | null): T | null =>
    owned?.owner === dashboardPackage ? owned.value : null;
  const shownNow = own(shown);
  return {
    frame: shownNow?.frame ?? null,
    shown: shownNow?.ref ?? null,
    layers: shownNow?.layers ?? null,
    variables: own(variables),
    choice: own(choice),
  };
}
