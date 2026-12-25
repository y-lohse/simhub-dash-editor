// One screen as a frame the canvas showed would have shown it: docs/decisions/0030-preview-pictures.md.
import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { screenIdentity } from '../model/screen-identity';
import { computeDashboardFrame, type DashboardFrame, type ScreenPick } from './compute-frame';
import type { FrameTime, TestValues } from './live-formula';
import { copyLiveState, type LiveState } from './live-state';
import type { GameState } from './screen-choice';

/** A frame of the running dashboard, with what it was computed from. */
export interface LiveMoment {
  /** The live state before the frame. Never computed on: each still takes a copy. */
  readonly state: LiveState;
  /** The dashboard's screen the frame showed, as `screenIdentity` names it; null for a widget's. */
  readonly shown: string | null;
  readonly gameState: GameState;
  readonly testValues: TestValues;
  readonly time: FrameTime;
}

/** `computeDashboardFrame`, also giving the moment of the frame. */
export function computeFrameAndMoment(
  main: DashboardFile,
  widgetFiles: readonly DashboardFile[],
  gameState: GameState,
  pick: ScreenPick | null,
  testValues: TestValues,
  time: FrameTime,
  state: LiveState,
): { frame: DashboardFrame; moment: LiveMoment } {
  const before = copyLiveState(state);
  const frame = computeDashboardFrame(main, widgetFiles, gameState, pick, testValues, time, state);
  const { shown: on } = frame;
  const shown =
    on?.file === main
      ? screenIdentity(main.dashboard.Screens?.[on.screenIndex], on.screenIndex)
      : null;
  return { frame, moment: { state: before, shown, gameState, testValues, time } };
}

/** The frame of `moment`, had it shown the main file's screen `screenIndex`. */
export function computeStill(
  { main, widgets }: DashboardPackage,
  screenIndex: number,
  { state, shown, gameState, testValues, time }: LiveMoment,
): DashboardFrame {
  const screen = main.dashboard.Screens?.[screenIndex];
  const own = copyLiveState(state);
  if (screenIdentity(screen, screenIndex) !== shown) {
    own.rootScreenName = screen?.Name ?? null;
    // What a refresh limit keeps there is from when the screen was last on the canvas.
    forgetRefreshes(own);
  }
  return computeDashboardFrame(
    main,
    widgets,
    gameState,
    { file: main, screenIndex },
    testValues,
    time,
    own,
  );
}

function forgetRefreshes(state: LiveState): void {
  state.refreshes.clear();
  for (const widget of state.widgets.values()) forgetRefreshes(widget.state);
}
