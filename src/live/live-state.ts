import { createFormulaMemory, type FormulaMemory } from '../formula/formula-memory';
import type { ParseResult } from '../formula/parse-formula';
import type { FormulaValue } from '../formula/values';
import type { LiveValue } from './convert-result';

export interface BindingState {
  /** The binding's time-based functions' memory. */
  readonly memory: FormulaMemory;
  /** The last value the binding set; SimHub leaves it when the binding fails. */
  last?: LiveValue;
}

/** What the live computation keeps from one frame to the next. Mutated by `computeScreen`. */
export interface LiveState {
  /** Keyed by binding location: file, screen, item path, property. */
  readonly bindings: Map<string, BindingState>;
  /** Parsed formulas, keyed by expression text. */
  readonly formulas: Map<string, ParseResult>;
  /** The `getvalue`/`setvalue` store. */
  readonly storedValues: Map<string, FormulaValue>;
}

export function createLiveState(): LiveState {
  return { bindings: new Map(), formulas: new Map(), storedValues: new Map() };
}

export function bindingState(state: LiveState, key: string): BindingState {
  let binding = state.bindings.get(key);
  if (binding === undefined) {
    binding = { memory: createFormulaMemory() };
    state.bindings.set(key, binding);
  }
  return binding;
}
