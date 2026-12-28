import { useCallback, useEffect, useRef, useState } from 'react';
import { computeDashboardFrame, type LiveLayers } from '../live/compute-frame';
import type { TestValues } from '../live/compute-screen';
import type { VariableProblem } from '../live/dashboard-variables';
import type { GameState } from '../live/screen-choice';
import type { DashboardPackage } from '../model/dashboard';
import { createLiveState, type LiveState } from '../live/live-state';
import type { OpenedWidget } from '../live/opened-widget';
import { computeFrameAndMoment, type LiveMoment } from '../live/still-frame';
import type { LivePick } from './opened-widgets';
import { createFrameThrottle, nextShownFrame, nextShownLayers, type ShownFrame } from './live-loop';
import { nextAutoChoice, sameScreen, type AutoChoice, type ScreenRef } from './shown-screen';
import { sameProblems, shownFileProblems } from './variable-display';
import type { TakeMoment } from './use-export';

/** How often the variable problems and `onSample` follow the live loop, which computes at 60 Hz. */
const VARIABLES_INTERVAL_MS = 100;

const NO_PROBLEMS: readonly VariableProblem[] = [];

export interface LiveView {
  /** Null until the first frame. */
  readonly frame: ShownFrame | null;
  /** The screen `frame` shows; null until the first frame. */
  readonly shown: ScreenRef | null;
  /** The version of the dashboard `frame` was computed from; null until the first frame. */
  readonly source: DashboardPackage | null;
  /** The layer screens drawn with `frame`; null until the first frame. */
  readonly layers: LiveLayers | null;
  /** The problems of the shown file's variables, at most ten times a second. */
  readonly variableProblems: readonly VariableProblem[];
  /** The main file's automatic screen choice; null until the first frame. */
  readonly choice: AutoChoice | null;
  /** The widget `frame` is of; null for a screen of the dashboard, and until the first frame. */
  readonly opened: ShownWidget | null;
  readonly takeMoment: TakeMoment;
  /** Computes a frame of the dashboard as it is now, at the time of the latest one. */
  readonly redraw: () => void;
}

/** What the app shows of the opened widget besides its frame. */
export interface ShownWidget {
  /** As `LivePick.key`. */
  readonly key: string;
  readonly pages: readonly number[];
  readonly hidden: boolean;
  readonly roles: boolean;
}

const NO_LAYERS: LiveLayers = { below: [], above: [] };

/**
 * Computes the open dashboard, as last edited, at 60 Hz while the page is visible: the screen `pick` (chosen by hand), or
 * with null the one the main file chooses for `gameState`, with the test values `testValuesAt`
 * gives for the frame's wall-clock time. With a widget opened, the frame is the widget's. Re-renders
 * only when the shown frame, the automatic choice or the variable problems change.
 * `onSample` gets the live state after a frame ten times a second, the opened widget's own with one.
 * The live state lives as long as the component: mount another one for another dashboard.
 */
export function useLiveScreen(
  dashboardPackage: DashboardPackage,
  pick: LivePick | null,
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
    opened: ShownWidget | null;
  } | null>(null);
  const [choice, setChoice] = useState<AutoChoice | null>(null);
  const [variableProblems, setVariableProblems] = useState(NO_PROBLEMS);
  // Read by the running loop, so that an edit or a changed value doesn't restart it.
  const current = useRef({ dashboardPackage, testValuesAt, pick, gameState });
  useEffect(() => {
    current.current = { dashboardPackage, testValuesAt, pick, gameState };
  }, [dashboardPackage, testValuesAt, pick, gameState]);
  const currentOnSample = useRef(onSample);
  useEffect(() => {
    currentOnSample.current = onSample;
  }, [onSample]);

  const momentsAwaited = useRef<((moment: LiveMoment | null) => void)[]>([]);
  const takeMoment = useCallback(
    () =>
      new Promise<LiveMoment | null>((resolve) => {
        momentsAwaited.current.push(resolve);
      }),
    [],
  );

  const redrawRef = useRef<() => void>(() => undefined);
  const redraw = useCallback(() => {
    redrawRef.current();
  }, []);

  useEffect(() => {
    const awaited = momentsAwaited.current;
    const state = (liveState.current ??= createLiveState());
    let lastSource: DashboardPackage | null = null;
    let last: ShownFrame | null = null;
    let lastLayers: LiveLayers | null = null;
    let lastRef: ScreenRef | null = null;
    let lastOpened: ShownWidget | null = null;
    let lastChoice: AutoChoice | null = null;
    let lastProblems = NO_PROBLEMS;
    let sampledAtMs = -Infinity;
    let handle: number | null = null;
    const due = createFrameThrottle();

    let latestMs: number | null = null;

    const compute = (nowMs: number) => {
      latestMs = nowMs;
      const {
        dashboardPackage: source,
        testValuesAt: valuesAt,
        pick: picked,
        gameState: game,
      } = current.current;
      const { main, widgets } = source;
      const pickedFile = [main, ...widgets].find(
        (file) => file.fileName === picked?.screen.fileName,
      );
      const args: Parameters<typeof computeDashboardFrame> = [
        main,
        widgets,
        game,
        picked === null || pickedFile === undefined
          ? null
          : {
              file: pickedFile,
              screenIndex: picked.screen.screenIndex,
              opened: picked.opened,
            },
        valuesAt(new Date()),
        { nowMs, random: Math.random },
        state,
      ];
      const taken = awaited.length === 0 ? null : computeFrameAndMoment(...args);
      const computed = taken === null ? computeDashboardFrame(...args) : taken.frame;
      if (taken !== null) for (const resolve of awaited.splice(0)) resolve(taken.moment);
      const nextChoice = nextAutoChoice(lastChoice, computed.choice);
      if (nextChoice !== lastChoice) {
        lastChoice = nextChoice;
        setChoice(nextChoice);
      }
      if (computed.shown === null || computed.live === null) return;
      const { opened: widget } = computed;
      const live = widget?.live ?? computed.live;
      const layers = widget === null ? computed.layers : NO_LAYERS;
      const file = picked?.opened.at(-1)?.file ?? computed.shown.file;
      const { screenIndex } = widget ?? computed.shown;
      const ref = { fileName: file.fileName, screenIndex };
      const nextOpened = nextShownWidget(lastOpened, widget, picked?.key ?? '');
      const moved = !sameScreen(lastRef, ref) || nextOpened?.key !== lastOpened?.key;
      if (moved || nowMs - sampledAtMs >= VARIABLES_INTERVAL_MS) {
        sampledAtMs = nowMs;
        currentOnSample.current(widget?.state ?? state);
        const layerVariables = [...layers.below, ...layers.above].map((layer) => layer.variables);
        const problems = shownFileProblems(live.variables, layerVariables);
        if (!sameProblems(lastProblems, problems)) {
          lastProblems = problems;
          setVariableProblems(problems);
        }
      }
      const next = nextShownFrame(last, live);
      const nextLayers = nextShownLayers(lastLayers, layers);
      const same = next === last && nextLayers === lastLayers && nextOpened === lastOpened;
      if (same && source === lastSource && !moved) return;
      lastOpened = nextOpened;
      lastSource = source;
      last = next;
      lastLayers = nextLayers;
      lastRef = ref;
      setShown({ ref, source, frame: next, layers: nextLayers, opened: nextOpened });
    };
    const tick = (nowMs: number) => {
      handle = requestAnimationFrame(tick);
      if (due(nowMs)) compute(nowMs);
    };
    // No time passes: the clock is that of the frames.
    redrawRef.current = () => {
      if (latestMs !== null) compute(latestMs);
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
      for (const resolve of awaited.splice(0)) resolve(null);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return {
    frame: shown?.frame ?? null,
    shown: shown?.ref ?? null,
    source: shown?.source ?? null,
    layers: shown?.layers ?? null,
    variableProblems,
    choice,
    opened: shown?.opened ?? null,
    takeMoment,
    redraw,
  };
}

/** `shown` itself when `widget` says the same; null without a widget. */
function nextShownWidget(
  shown: ShownWidget | null,
  widget: OpenedWidget | null,
  key: string,
): ShownWidget | null {
  if (widget === null) return null;
  const { pages, hidden, roles } = widget;
  return shown?.key === key &&
    shown.hidden === hidden &&
    shown.roles === roles &&
    shown.pages.length === pages.length &&
    shown.pages.every((page, i) => page === pages[i])
    ? shown
    : { key, pages, hidden, roles };
}
