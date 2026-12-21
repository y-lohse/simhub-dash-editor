import { createFormulaMemory, type FormulaMemory } from '../formula/formula-memory';
import type { ParseResult } from '../formula/parse-formula';
import type { FormulaValue } from '../formula/values';
import type { Item, Screen } from '../model/dashboard';
import type { LiveValue } from './convert-result';

export interface BindingState {
  /** The binding's time-based functions' memory. */
  readonly memory: FormulaMemory;
  /** The last value the binding set; SimHub leaves it when the binding fails. */
  last?: LiveValue;
}

export interface VariableState {
  /** The variable's time-based functions' memory. */
  readonly memory: FormulaMemory;
  /** What `[variable.Name]` reads: null until the variable first computes. */
  value: FormulaValue;
  /** Whether the variable was computed on an earlier frame, for `EvaluateOnlyOnce`. */
  computed: boolean;
}

/** One widget instance: its own live state, and the screen it froze on (`FreezePageChanges`). */
export interface WidgetState {
  readonly state: LiveState;
  frozenScreenIndex?: number;
}

/** An object computed from `source` on an earlier frame. */
export interface Reused<T> {
  readonly source: T;
  readonly computed: T;
}

/** What the live computation keeps from one frame to the next. Mutated by `computeScreen`. */
export interface LiveState {
  /** Keyed by binding location: file, screen, item path (with its layer copies), property. */
  readonly bindings: Map<string, BindingState>;
  /** Last computed items, keyed by file, screen and item path (then ` placed` after a group layout). */
  readonly items: Map<string, Reused<Item>>;
  /** Last computed screens, keyed by file and screen. */
  readonly screens: Map<string, Reused<Screen>>;
  /**
   * Keyed by file and index in the file's variable list; the variables a `WidgetItem` passes by
   * the item's location and the index in its list.
   */
  readonly variables: Map<string, VariableState>;
  /** The widget instances shown by this file, keyed by the WidgetItem's location and widget file. */
  readonly widgets: Map<string, WidgetState>;
  /** Parsed formulas, keyed by expression text. */
  readonly formulas: Map<string, ParseResult>;
  /** The `getvalue`/`setvalue` store. */
  readonly storedValues: Map<string, FormulaValue>;
  /** The `Name` of the screen whose bindings were computed last; null before the first frame. */
  rootScreenName: string | null;
}

export function createLiveState(): LiveState {
  return {
    bindings: new Map(),
    items: new Map(),
    screens: new Map(),
    variables: new Map(),
    widgets: new Map(),
    formulas: new Map(),
    storedValues: new Map(),
    rootScreenName: null,
  };
}

/** The instance's state: fresh on its first frame, sharing only the parsed formulas. */
export function widgetState(state: LiveState, key: string): WidgetState {
  let widget = state.widgets.get(key);
  if (widget === undefined) {
    widget = { state: { ...createLiveState(), formulas: state.formulas } };
    state.widgets.set(key, widget);
  }
  return widget;
}

export function bindingState(state: LiveState, key: string): BindingState {
  let binding = state.bindings.get(key);
  if (binding === undefined) {
    binding = { memory: createFormulaMemory() };
    state.bindings.set(key, binding);
  }
  return binding;
}

export function variableState(state: LiveState, key: string): VariableState {
  let variable = state.variables.get(key);
  if (variable === undefined) {
    variable = { memory: createFormulaMemory(), value: null, computed: false };
    state.variables.set(key, variable);
  }
  return variable;
}
