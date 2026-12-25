// The order of one frame: docs/format/simhub-item-model.md, "Dashboard variables", "Screen choice"
// and "Overlay and layer screens".
import type { DashboardFile } from '../model/dashboard';
import {
  computeLayerScreen,
  computeScreen,
  type LiveLayerScreen,
  type LiveScreen,
} from './compute-screen';
import { computeVariablesBeforeScreenRoles } from './dashboard-variables';
import { chooseLayerScreens } from './layer-screens';
import type { FrameTime, TestValues } from './live-formula';
import type { LiveState } from './live-state';
import { wayTo, type OpenedStep, type OpenedWidget, type Opening } from './opened-widget';
import {
  chooseScreen,
  computeEnabledFormulas,
  type GameState,
  type ScreenChoice,
} from './screen-choice';

/** A screen of one of the package's files. */
export interface ScreenPick {
  readonly file: DashboardFile;
  readonly screenIndex: number;
  /**
   * The way from this screen to the widget opened on its own canvas. The dashboard is computed as
   * without it, only that what is on the way is computed even while it is hidden.
   */
  readonly opened?: readonly OpenedStep[];
}

/** The layer screens drawn with the shown screen, computed, each list the first lowest. */
export interface LiveLayers {
  /** Background layers, under the shown screen. */
  readonly below: readonly LiveLayerScreen[];
  /** Foreground layers, then overlays, over the shown screen. */
  readonly above: readonly LiveLayerScreen[];
}

export interface DashboardFrame {
  /**
   * The main file's automatic screen choice, made every frame even while a screen is picked; its
   * problems include those of the overlay triggers.
   */
  readonly choice: ScreenChoice;
  /** The screen computed: the picked one, or the automatic choice; null when there is none. */
  readonly shown: ScreenPick | null;
  readonly live: LiveScreen | null;
  /** None when the shown screen is not one of the main file's, or is itself a layer screen. */
  readonly layers: LiveLayers;
  /** The widget `pick` opens, whose results `live` leaves out. */
  readonly opened: OpenedWidget | null;
}

const NO_LAYERS: LiveLayers = { below: [], above: [] };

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
  const screenChoice = chooseScreen(main, gameState, testValues, time, state);
  const shown: ScreenPick | null =
    pick ??
    (screenChoice.screenIndex === null
      ? null
      : { file: main, screenIndex: screenChoice.screenIndex });
  const layerChoice = chooseLayerScreens(
    main,
    shown?.file === main ? shown.screenIndex : null,
    screenChoice.enabled,
    testValues,
    time,
    state,
  );
  const choice = { ...screenChoice, problems: [...screenChoice.problems, ...layerChoice.problems] };
  if (shown === null) return { choice, shown, live: null, layers: NO_LAYERS, opened: null };
  const screen = shown.file.dashboard.Screens?.[shown.screenIndex];
  if (screen === undefined) {
    throw new Error(`${shown.file.fileName} has no screen ${String(shown.screenIndex)}`);
  }
  const opening: Opening = { pages: [], hidden: false, opened: null };
  const live = computeScreen(
    shown.file,
    screen,
    widgetFiles,
    testValues,
    time,
    state,
    gameState,
    shown.file === main ? before : undefined,
    wayTo(shown.opened ?? [], opening),
  );
  if (opening.opened === null && (shown.opened ?? []).length > 0) {
    throw new Error(`No widget is where ${shown.file.fileName} was to open one`);
  }
  const layer = (index: number) =>
    computeLayerScreen(main, index, widgetFiles, testValues, time, state, gameState);
  // A shown widget file's screen formulas, for the editor to say what they give.
  if (shown.file !== main) computeEnabledFormulas(shown.file, testValues, time, state);
  const below = layerChoice.background.map(layer);
  const above = [...layerChoice.foreground, ...layerChoice.overlays].map(layer);
  return { choice, shown, live, layers: { below, above }, opened: opening.opened };
}
