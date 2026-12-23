import { useEffect, useRef, useState } from 'react';
import { computeDashboardFrame, type LiveLayers } from '../live/compute-frame';
import type { TestValues } from '../live/compute-screen';
import type { GameState } from '../live/screen-choice';
import type { DashboardPackage } from '../model/dashboard';
import { createLiveState, type LiveState } from '../live/live-state';
import { createFrameThrottle, nextShownFrame, nextShownLayers, type ShownFrame } from './live-loop';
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
  /** The version of the dashboard `frame` was computed from; null until the first frame. */
  readonly source: DashboardPackage | null;
  /** The layer screens drawn with `frame`; null until the first frame. */
  readonly layers: LiveLayers | null;
  /** The frame's variables, at most ten times a second; null until the first frame. */
  readonly variables: readonly VariableGroup[] | null;
  /** The main file's automatic screen choice; null until the first frame. */
  readonly choice: AutoChoice | null;
}

/**
 * Computes the open dashboard, as last edited, at 60 Hz while the page is visible: the screen `pick` (chosen by hand), or
 * with null the one the main file chooses for `gameState`, with the test values `testValuesAt`
 * gives for the frame's wall-clock time. Re-renders only when the shown frame, the automatic
 * choice or the shown variables change.
 * `onSample` gets the live state after a frame ten times a second.
 * The live state lives as long as the component: mount another one for another dashboard.
 */
export function useLiveScreen(
  dashboardPackage: DashboardPackage,
  pick: ScreenRef | null,
  gameState: GameState,
  testValuesAt: (wallClock: Date) => TestValues,
  onSample: (state: LiveState) => void,
): LiveView {
  const liveState = useRef<LiveState | null>(null);
  const [shown, setShown] = useState<{
    ref: ScreenRef;
    source: DashboardPackage;
    frame: ShownFrame;
    layers: LiveLayers;
  } | null>(null);
  const [choice, setChoice] = useState<AutoChoice | null>(null);
  const [variables, setVariables] = useState<readonly VariableGroup[] | null>(null);
  // Read by the running loop, so that an edit or a changed value doesn't restart it.
  const current = useRef({ dashboardPackage, testValuesAt, pick, gameState });
  useEffect(() => {
    current.current = { dashboardPackage, testValuesAt, pick, gameState };
  }, [dashboardPackage, testValuesAt, pick, gameState]);
  const currentOnSample = useRef(onSample);
  useEffect(() => {
    currentOnSample.current = onSample;
  }, [onSample]);

  useEffect(() => {
    const state = (liveState.current ??= createLiveState());
    let lastSource: DashboardPackage | null = null;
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
      const {
        dashboardPackage: source,
        testValuesAt: valuesAt,
        pick: picked,
        gameState: game,
      } = current.current;
      const { main, widgets } = source;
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
        setChoice(nextChoice);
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
          setVariables(groups);
        }
      }
      const next = nextShownFrame(last, computed.live);
      const nextLayers = nextShownLayers(lastLayers, computed.layers);
      if (next === last && nextLayers === lastLayers && source === lastSource && !moved) return;
      lastSource = source;
      last = next;
      lastLayers = nextLayers;
      lastRef = ref;
      setShown({ ref, source, frame: next, layers: nextLayers });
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
  }, []);

  return {
    frame: shown?.frame ?? null,
    shown: shown?.ref ?? null,
    source: shown?.source ?? null,
    layers: shown?.layers ?? null,
    variables,
    choice,
  };
}
