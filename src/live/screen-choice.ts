// How SimHub picks the screen to show: docs/format/simhub-item-model.md, "Screen choice".
import { conversionText, toDouble } from '../formula/conversions';
import type { DashboardFile, Screen } from '../model/dashboard';
import { screenLabel } from './compute-screen';
import { computeFormula, type FrameTime, type TestValues } from './live-formula';
import { bindingState, type LiveState } from './live-state';

/** What the game is doing: running with the car on track, running with the car in the pits, or not running. */
export type GameState = 'driving' | 'inPits' | 'idle';

/** The role the chosen screen carries; `any` when no enabled screen has a role that fits. */
export type ScreenMode = 'inGame' | 'pit' | 'idle' | 'any';

/** A screen formula the editor could not compute, for the editor's problem list. */
export interface ScreenProblem {
  readonly file: string;
  readonly screen: string;
  readonly reason: string;
}

export interface ScreenChoice {
  /** The index of the chosen screen in the file's `Screens`; null when the file has none. */
  readonly screenIndex: number | null;
  readonly mode: ScreenMode;
  /** Whether each screen's `ScreenEnabledExpression` lets it be chosen this frame, by index. */
  readonly enabled: readonly boolean[];
  /** Each problem once. */
  readonly problems: readonly ScreenProblem[];
}

const ROLE: Record<Exclude<ScreenMode, 'any'>, 'InGameScreen' | 'PitScreen' | 'IdleScreen'> = {
  inGame: 'InGameScreen',
  pit: 'PitScreen',
  idle: 'IdleScreen',
};

/**
 * Step two of a frame: computes every screen's `ScreenEnabledExpression` and chooses the screen
 * `file` shows in `gameState`. Run it after `computeVariablesBeforeScreenRoles` of the same frame,
 * whose variables the formulas read; `state` keeps the choice and each mode's last screen.
 */
export function chooseScreen(
  file: DashboardFile,
  gameState: GameState,
  testValues: TestValues,
  time: FrameTime,
  state: LiveState,
): ScreenChoice {
  const screens = file.dashboard.Screens ?? [];
  const problems = new Map<string, ScreenProblem>();
  const enabled = screens.map((screen, index) =>
    screenEnabled(file, screen, index, testValues, time, state, (reason) => {
      const problem = { file: file.fileName, screen: screenLabel(screen, index), reason };
      problems.set(JSON.stringify(Object.values(problem)), problem);
    }),
  );
  const candidates = screens.flatMap((screen, index) =>
    enabled[index] === true && !isLayerScreen(screen) ? [index] : [],
  );
  const carrying = (mode: ScreenMode) =>
    mode === 'any'
      ? candidates
      : candidates.filter((index) => screens[index]?.[ROLE[mode]] === true);
  const mode = screenMode(gameState, (role) => carrying(role).length > 0);
  const choice = state.screenChoice;
  const fitting = carrying(mode);
  const remembered = choice.lastByMode.get(mode);
  let screenIndex: number | null;
  if (choice.mode === mode && choice.current !== null && fitting.includes(choice.current)) {
    screenIndex = choice.current;
  } else if (remembered !== undefined && fitting.includes(remembered)) {
    screenIndex = remembered;
  } else {
    screenIndex = fitting[0] ?? choice.current ?? firstScreen(screens);
  }
  choice.mode = mode;
  choice.current = screenIndex;
  if (screenIndex !== null && fitting.includes(screenIndex))
    choice.lastByMode.set(mode, screenIndex);
  return { screenIndex, mode, enabled, problems: [...problems.values()] };
}

function screenMode(gameState: GameState, anyCarries: (mode: ScreenMode) => boolean): ScreenMode {
  if (gameState !== 'idle' && anyCarries('inGame')) {
    return gameState === 'inPits' && anyCarries('pit') ? 'pit' : 'inGame';
  }
  return anyCarries('idle') ? 'idle' : 'any';
}

/** Overlay, background and foreground screens are drawn with the chosen screen, never as it. */
export function isLayerScreen(screen: Screen): boolean {
  return (
    screen.IsOverlayLayer === true ||
    screen.IsBackgroundLayer === true ||
    screen.IsForegroundLayer === true
  );
}

/** With no screen to choose from, before any choice: the first screen that is not a layer. */
function firstScreen(screens: readonly Screen[]): number | null {
  if (screens.length === 0) return null;
  const index = screens.findIndex((screen) => !isLayerScreen(screen));
  return index < 0 ? 0 : index;
}

function screenEnabled(
  file: DashboardFile,
  screen: Screen,
  index: number,
  testValues: TestValues,
  time: FrameTime,
  state: LiveState,
  report: (reason: string) => void,
): boolean {
  const formula = screen.ScreenEnabledExpression;
  const expression = formula?.Expression ?? '';
  if (expression.trim() === '') return true;
  const interpreter = formula?.Interpreter ?? 0;
  if (interpreter !== 0) {
    report(
      interpreter === 1
        ? 'JavaScript formulas are not supported; the screen counts as off'
        : `formula Interpreter ${String(interpreter)} is unknown; the screen counts as off`,
    );
    return false;
  }
  const last = state.rootScreenName;
  const { memory } = bindingState(
    state,
    `${file.fileName}/screen ${String(index)}/ScreenEnabledExpression`,
  );
  const result = computeFormula(
    expression,
    {
      file,
      testValues,
      time,
      state,
      screenNames: { active: last, root: last },
      passed: new Map(),
      repeatIndices: [],
    },
    memory,
    report,
  );
  if ('reason' in result) {
    report(`${result.reason}; the screen counts as off`);
    return false;
  }
  const number = toDouble(result.value);
  if (number === undefined) {
    const shown =
      typeof result.value === 'string' ? `"${result.value}"` : conversionText(result.value);
    report(`${shown} is not a number; the screen counts as off`);
    return false;
  }
  return number > 0;
}
