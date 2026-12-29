import {
  copyFormulaMemory,
  createFormulaMemory,
  type FormulaMemory,
} from '../formula/formula-memory';
import type { ParseResult } from '../formula/parse-formula';
import type { FormulaValue } from '../formula/values';
import type { Formula, Item, Screen } from '../model/dashboard';
import type { LiveValue } from './convert-result';
import type { FormulaFailure } from './live-formula';
import type { VariableProblem } from './dashboard-variables';
import type { OverlayState } from './layer-screens';
import type { RefreshState } from './refresh-limits';
import type { ScreenMode, ScreenProblem } from './screen-choice';

export interface BindingState {
  /** The binding's time-based functions' memory. */
  readonly memory: FormulaMemory;
  /** The last value the binding set; SimHub leaves it when the binding fails. */
  last?: LiveValue;
  /** The property's written value at the last computation; `last` does not outlive a change of it. */
  written?: unknown;
  /** Its formula's result in its last computation; undefined when the formula failed. */
  result?: FormulaValue;
  /** The `FormatString` its last computation applied: a text property's only. */
  format?: string;
  /** What its last computation reported, listed again while its item is not recomputed. */
  problems: readonly string[];
  /** Why its formula failed in its last computation, and the expression that did. */
  failure?: FormulaFailure & { readonly source: string };
  /** The binding's `ADDED_BINDING`: another one is another binding, which starts afresh. */
  readonly added: number | undefined;
}

export interface VariableState {
  /** The variable's time-based functions' memory. */
  readonly memory: FormulaMemory;
  /** What `[variable.Name]` reads: null until the variable first computes. */
  value: FormulaValue;
  /** Whether the variable was computed on an earlier frame, for `EvaluateOnlyOnce`. */
  computed: boolean;
  /** The formula it was last computed from; `EvaluateOnlyOnce` computes a changed one again. */
  formula?: Formula;
  /** As `BindingState.failure`, for the last computation. */
  failure?: BindingState['failure'];
  /** For a widget's variable: whether `value` is the one its item passed, not its own. */
  passed?: boolean;
  /** For a variable a `WidgetItem` passes: whether its last computation gave nothing. */
  failed?: boolean;
  /**
   * Listed again while the variable is not computed: all a variable a `WidgetItem` passes
   * reported, and why an `EvaluateOnlyOnce` one failed.
   */
  problems: readonly string[];
}

/** One widget instance: its own live state, and the screen it froze on (`FreezePageChanges`). */
export interface WidgetState {
  readonly state: LiveState;
  frozen?: FrozenScreen;
  /** The screen its `InitialScreenIndex` last picked, with screen roles and activation. */
  selected?: string;
  /** What its screens' formulas last reported, listed again while it is not recomputed. */
  screenProblems: readonly ScreenProblem[];
  /** What its variables' last computation reported, listed again while it is not recomputed. */
  variableProblems: readonly VariableProblem[];
}

/** The screen a widget keeps showing, and the written values it was chosen from. */
export interface FrozenScreen {
  readonly screen: string;
  /** The screen the written `InitialScreenIndex` names, so that reordering them is no change. */
  readonly written: string;
  readonly FreezePageChanges?: boolean;
}

/** An object computed from `source` on an earlier frame. */
export interface Reused<T> {
  readonly source: T;
  readonly computed: T;
}

/** What the live computation keeps from one frame to the next. Mutated by `computeScreen`. */
export interface LiveState {
  /** Keyed by item (`itemKey`) and property, or by file, screen and screen formula. */
  readonly bindings: Map<string, BindingState>;
  /** Last computed items, keyed by item (then ` placed` after a group layout). */
  readonly items: Map<string, Reused<Item>>;
  /** Last computed screens, keyed by file and screen. */
  readonly screens: Map<string, Reused<Screen>>;
  /**
   * Keyed by the variable's identity (`variableKey`); those a `WidgetItem` passes by the item and
   * theirs (`passedKey`).
   */
  readonly variables: Map<string, VariableState>;
  /** The widget instances shown by this file, keyed by the WidgetItem and widget file. */
  readonly widgets: Map<string, WidgetState>;
  /**
   * The items and screens with refresh limits, keyed like `items` and `screens`, as of their last
   * computation.
   */
  readonly refreshes: Map<string, RefreshState>;
  /** Parsed formulas, keyed by expression text. */
  readonly formulas: Map<string, ParseResult>;
  /** The `getvalue`/`setvalue` store. */
  readonly storedValues: Map<string, FormulaValue>;
  /** The `Name` of the screen whose bindings were computed last; null before the first frame. */
  rootScreenName: string | null;
  /** The automatic screen choice of the last frame, and the screen each mode was last on. */
  readonly screenChoice: ScreenChoiceState;
  /** The overlay screens' showing, keyed by file and screen. */
  readonly overlays: Map<string, OverlayState>;
}

export interface ScreenChoiceState {
  /** The screen chosen last frame, as `screenIdentity` names it; null before the first choice. */
  current: string | null;
  readonly lastByMode: Map<ScreenMode, string>;
  /** The remembered screens that were deleted, the latest last, for undo to bring back. */
  readonly displaced: Map<ScreenMode, string[]>;
}

export function createLiveState(): LiveState {
  return {
    bindings: new Map(),
    items: new Map(),
    screens: new Map(),
    variables: new Map(),
    widgets: new Map(),
    refreshes: new Map(),
    formulas: new Map(),
    storedValues: new Map(),
    rootScreenName: null,
    screenChoice: { current: null, lastByMode: new Map(), displaced: new Map() },
    overlays: new Map(),
  };
}

/** A copy that frames can be computed on without `state` noticing; the parsed formulas are shared. */
export function copyLiveState(state: LiveState): LiveState {
  return {
    bindings: copyEntries(state.bindings, withOwnMemory),
    items: new Map(state.items),
    screens: new Map(state.screens),
    variables: copyEntries(state.variables, withOwnMemory),
    widgets: copyEntries(state.widgets, (widget) => ({
      ...widget,
      state: copyLiveState(widget.state),
    })),
    refreshes: copyEntries(state.refreshes, (refresh) => ({ ...refresh })),
    formulas: state.formulas,
    storedValues: new Map(state.storedValues),
    rootScreenName: state.rootScreenName,
    screenChoice: {
      current: state.screenChoice.current,
      lastByMode: new Map(state.screenChoice.lastByMode),
      displaced: new Map(state.screenChoice.displaced),
    },
    overlays: copyEntries(state.overlays, (overlay) => ({ ...overlay })),
  };
}

function withOwnMemory<T extends { readonly memory: FormulaMemory }>(entry: T): T {
  return { ...entry, memory: copyFormulaMemory(entry.memory) };
}

function copyEntries<T>(entries: ReadonlyMap<string, T>, copy: (entry: T) => T): Map<string, T> {
  return new Map([...entries].map(([key, entry]) => [key, copy(entry)]));
}

/** The instance's state: fresh on its first frame, sharing only the parsed formulas. */
export function widgetState(state: LiveState, key: string): WidgetState {
  let widget = state.widgets.get(key);
  if (widget === undefined) {
    widget = {
      state: { ...createLiveState(), formulas: state.formulas },
      variableProblems: [],
      screenProblems: [],
    };
    state.widgets.set(key, widget);
  }
  return widget;
}

export function bindingState(state: LiveState, key: string, added?: number): BindingState {
  let binding = state.bindings.get(key);
  if (binding === undefined || binding.added !== added) {
    binding = { memory: createFormulaMemory(), problems: [], added };
    state.bindings.set(key, binding);
  }
  return binding;
}

export function variableState(state: LiveState, key: string): VariableState {
  let variable = state.variables.get(key);
  if (variable === undefined) {
    variable = { memory: createFormulaMemory(), value: null, computed: false, problems: [] };
    state.variables.set(key, variable);
  }
  return variable;
}
