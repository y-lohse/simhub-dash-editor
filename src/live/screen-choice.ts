// How SimHub picks the screen to show: docs/format/simhub-item-model.md, "Screen choice".
import { conversionText, toDouble } from '../formula/conversions';
import type { FormulaValue } from '../formula/values';
import type { DashboardFile, Screen } from '../model/dashboard';
import { indexOfScreen, screenIdentity } from '../model/screen-identity';
import { screenKey, type BindingResult } from './item-inspection';
import { computeFormula, type FormulaFrame, type FrameTime, type TestValues } from './live-formula';
import {
  bindingState,
  type LiveState,
  type ScreenChoiceState,
  type WidgetState,
} from './live-state';

/** What the game is doing: running with the car on track, running with the car in the pits, or not running. */
export type GameState = 'driving' | 'inPits' | 'idle';

/** The role the chosen screen carries; `any` when no enabled screen has a role that fits. */
export type ScreenMode = 'inGame' | 'pit' | 'idle' | 'any';

export type ScreenFormulaProperty = 'ScreenEnabledExpression' | 'OverlayTriggerExpression';

export type LayerScreenIdProperty = 'BackgroundLayerScreenId' | 'ForegroundLayerScreenId';

/** A screen formula the editor could not compute, or a layer screen it could not find, for the editor's problem list. */
export interface ScreenProblem {
  readonly file: string;
  readonly screen: string;
  readonly property: ScreenFormulaProperty | LayerScreenIdProperty;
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

const MODES: readonly ScreenMode[] = ['inGame', 'pit', 'idle', 'any'];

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
  const { enabled, problems } = computeEnabledFormulas(file, testValues, time, state);
  const picked = pickScreen(screens, enabled, gameState, state.screenChoice);
  return { ...picked, enabled, problems };
}

/** Every screen's `ScreenEnabledExpression`, computed for this frame, choosing none. */
export function computeEnabledFormulas(
  file: DashboardFile,
  testValues: TestValues,
  time: FrameTime,
  state: LiveState,
): Pick<ScreenChoice, 'enabled' | 'problems'> {
  const problems = new Map<string, ScreenProblem>();
  const last = state.rootScreenName;
  const formulas: FormulaFrame = {
    file,
    testValues,
    time,
    state,
    screenNames: { active: last, root: last },
    passed: new Map(),
    repeatIndices: [],
  };
  const enabled = enabledScreens(formulas, problems);
  return { enabled, problems: [...problems.values()] };
}

/** `computeEnabledFormulas` in a frame already made, such as a widget copy's. */
export function enabledScreens(
  formulas: FormulaFrame,
  problems = new Map<string, ScreenProblem>(),
): boolean[] {
  return (formulas.file.dashboard.Screens ?? []).map((_, index) =>
    screenFormulaOn(formulas, index, 'ScreenEnabledExpression', problems),
  );
}

/**
 * The screen a widget with `EnableScreenRolesAndActivation` shows, `formulas` being its widget
 * file's frame and `selected` the screen its `InitialScreenIndex` picks: docs/format/
 * simhub-item-model.md, "Widgets in a frame".
 */
export function chooseWidgetScreen(
  formulas: FormulaFrame,
  gameState: GameState,
  widget: WidgetState,
  selected: number,
): { screenIndex: number; problems: readonly ScreenProblem[] } {
  const screens = formulas.file.dashboard.Screens ?? [];
  const problems = new Map<string, ScreenProblem>();
  const enabled = screens.map((_, index) =>
    screenFormulaOn(formulas, index, 'ScreenEnabledExpression', problems),
  );
  const choice = widget.state.screenChoice;
  const identity = screenIdentity(screens[selected], selected);
  if (widget.selected !== identity) {
    widget.selected = identity;
    choice.current = identity;
    for (const mode of MODES) choice.lastByMode.set(mode, identity);
    choice.displaced.clear();
  }
  const { screenIndex } = pickScreen(screens, enabled, gameState, choice);
  return { screenIndex: screenIndex ?? selected, problems: [...problems.values()] };
}

/** The screen of the mode `gameState` calls for, among the screens `enabled` lets be chosen. */
function pickScreen(
  screens: readonly Screen[],
  enabled: readonly boolean[],
  gameState: GameState,
  choice: ScreenChoiceState,
): { screenIndex: number | null; mode: ScreenMode } {
  const candidates = screens.flatMap((screen, index) =>
    enabled[index] === true && !isLayerScreen(screen) ? [index] : [],
  );
  const carrying = (mode: ScreenMode) =>
    mode === 'any'
      ? candidates
      : candidates.filter((index) => screens[index]?.[ROLE[mode]] === true);
  const mode = screenMode(gameState, (role) => carrying(role).length > 0);
  const fitting = carrying(mode);
  // SimHub first keeps the current screen while the mode stays; without hand navigation feeding
  // the choice, that screen is always the one the mode remembers.
  const remembered = rememberedScreen(screens, fitting, mode, choice);
  const current = choice.current === null ? -1 : indexOfScreen(screens, choice.current);
  const screenIndex = remembered ?? fitting[0] ?? (current < 0 ? firstScreen(screens) : current);
  choice.current = screenIndex === null ? null : screenIdentity(screens[screenIndex], screenIndex);
  if (choice.current !== null && screenIndex !== null && fitting.includes(screenIndex))
    choice.lastByMode.set(mode, choice.current);
  return { screenIndex, mode };
}

/**
 * The fitting screen the mode remembers, if any. A deleted one is set aside and remembered again
 * once undo brings it back.
 */
function rememberedScreen(
  screens: readonly Screen[],
  fitting: readonly number[],
  mode: ScreenMode,
  { lastByMode, displaced }: ScreenChoiceState,
): number | undefined {
  const aside = displaced.get(mode) ?? [];
  const back = aside.findLastIndex((identity) => indexOfScreen(screens, identity) >= 0);
  const restored = aside[back];
  if (restored !== undefined) {
    displaced.set(mode, aside.slice(0, back));
    lastByMode.set(mode, restored);
  }
  const last = lastByMode.get(mode);
  if (last === undefined) return undefined;
  const index = indexOfScreen(screens, last);
  if (index < 0) {
    displaced.set(mode, [...(displaced.get(mode) ?? []), last]);
    lastByMode.delete(mode);
  }
  return fitting.includes(index) ? index : undefined;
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

const OFF: Record<ScreenFormulaProperty, string> = {
  ScreenEnabledExpression: 'the screen counts as off',
  OverlayTriggerExpression: 'the overlay counts as not triggered',
};

export function screenLabel(screen: Screen, index: number): string {
  return screen.Name ?? `screen ${String(index + 1)}`;
}

/**
 * Computes a screen formula of the screen `index` of the file of `formulas`: whether its result is above zero. A
 * blank formula is on; a formula that fails is off, with its problem added to `problems`. Its memory is kept per screen and property.
 */
export function screenFormulaOn(
  formulas: FormulaFrame,
  index: number,
  property: ScreenFormulaProperty,
  problems: Map<string, ScreenProblem>,
): boolean {
  const { file, state } = formulas;
  const screen = file.dashboard.Screens?.[index];
  if (screen === undefined) throw new Error(`${file.fileName} has no screen ${String(index)}`);
  const report = (reason: string) => {
    const problem = { file: file.fileName, screen: screenLabel(screen, index), property, reason };
    problems.set(JSON.stringify(Object.values(problem)), problem);
  };
  const formula = screen[property];
  const expression = formula?.Expression ?? '';
  if (expression.trim() === '') return true;
  const off = OFF[property];
  const binding = bindingState(state, screenFormulaKey(file, screen, index, property));
  binding.failure = undefined;
  const reasons: string[] = [];
  const failed = (reason: string) => {
    reasons.push(reason);
    report(reason);
  };
  const computed = (on: boolean, value?: FormulaValue) => {
    binding.result = value;
    binding.last = on;
    binding.problems = reasons;
    return on;
  };
  const interpreter = formula?.Interpreter ?? 0;
  if (interpreter !== 0) {
    failed(
      interpreter === 1
        ? `JavaScript formulas are not supported; ${off}`
        : `formula Interpreter ${String(interpreter)} is unknown; ${off}`,
    );
    return computed(false);
  }
  const result = computeFormula(expression, formulas, binding.memory, failed, (failure) => {
    // The reason as reported, so that the editor doesn't say it twice.
    binding.failure = { ...failure, reason: `${failure.reason}; ${off}`, source: expression };
  });
  if ('reason' in result) {
    failed(`${result.reason}; ${off}`);
    return computed(false);
  }
  const number = toDouble(result.value);
  if (number === undefined) {
    const shown =
      typeof result.value === 'string' ? `"${result.value}"` : conversionText(result.value);
    failed(`${shown} is not a number; ${off}`);
    return computed(false, result.value);
  }
  return computed(number > 0, result.value);
}

function screenFormulaKey(
  file: DashboardFile,
  screen: Screen,
  index: number,
  property: ScreenFormulaProperty,
): string {
  return `${screenKey(file.fileName, screenIdentity(screen, index))}/${property}`;
}

/**
 * What the last computation of a screen formula gave, `value` being whether it held; null when it
 * never computed, as for a blank one.
 */
export function screenFormulaResult(
  state: LiveState,
  file: DashboardFile,
  index: number,
  property: ScreenFormulaProperty,
): BindingResult | null {
  const screen = file.dashboard.Screens?.[index];
  if (screen === undefined || (screen[property]?.Expression ?? '').trim() === '') return null;
  const binding = state.bindings.get(screenFormulaKey(file, screen, index, property));
  if (binding === undefined) return null;
  const { result, last: value, problems, failure } = binding;
  return { result, value, problems, ...(failure && { failure }) };
}

/** Whether the overlay screen's trigger and durations have it showing on the last frame. */
export function overlayShowing(state: LiveState, file: DashboardFile, index: number): boolean {
  const screen = file.dashboard.Screens?.[index];
  const key = screenKey(file.fileName, screenIdentity(screen, index));
  return (state.overlays.get(key)?.shownSinceMs ?? null) !== null;
}
