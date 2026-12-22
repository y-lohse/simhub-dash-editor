// The order of one frame: docs/format/simhub-item-model.md, "Dashboard variables" and "Screen choice".
import type { DashboardFile } from '../model/dashboard';
import { computeScreen, type LiveScreen } from './compute-screen';
import { computeVariablesBeforeScreenRoles } from './dashboard-variables';
import type { FrameTime, TestValues } from './live-formula';
import type { LiveState } from './live-state';
import { chooseScreen, type GameState, type ScreenChoice } from './screen-choice';

/** A screen of one of the package's files. */
export interface ScreenPick {
  readonly file: DashboardFile;
  readonly screenIndex: number;
}

export interface DashboardFrame {
  /** The main file's automatic screen choice, made every frame even while a screen is picked. */
  readonly choice: ScreenChoice;
  /** The screen computed: the picked one, or the automatic choice; null when there is none. */
  readonly shown: ScreenPick | null;
  readonly live: LiveScreen | null;
}

/**
 * Computes one frame of the package whose main file is `main`: the variables before screen roles,
 * the screen choice for `gameState`, then the other variables and the bindings of the screen shown,
 * `pick` when given (a screen chosen by hand, possibly of a widget file), else the chosen one.
 */
export function computeDashboardFrame(
  main: DashboardFile,
  widgetFiles: readonly DashboardFile[],
  gameState: GameState,
  pick: ScreenPick | null,
  testValues: TestValues,
  time: FrameTime,
  state: LiveState,
): DashboardFrame {
  const before = computeVariablesBeforeScreenRoles(main, testValues, time, state);
  const choice = chooseScreen(main, gameState, testValues, time, state);
  const shown: ScreenPick | null =
    pick ?? (choice.screenIndex === null ? null : { file: main, screenIndex: choice.screenIndex });
  if (shown === null) return { choice, shown, live: null };
  const screen = shown.file.dashboard.Screens?.[shown.screenIndex];
  if (screen === undefined) {
    throw new Error(`${shown.file.fileName} has no screen ${String(shown.screenIndex)}`);
  }
  const live =
    shown.file === main
      ? computeScreen(main, screen, widgetFiles, testValues, time, state, before)
      : computeScreen(shown.file, screen, widgetFiles, testValues, time, state);
  return { choice, shown, live };
}
