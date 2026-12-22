import { evaluateFormula } from '../formula/evaluate-formula';
import { createFormulaMemory } from '../formula/formula-memory';
import { findFormulaFunction } from '../formula/function-table';
import { hardwareAction, hardwareCallKey } from '../formula/hardware-functions';
import { parseFormula } from '../formula/parse-formula';
import type { FormulaValue } from '../formula/values';
import type { HardwareCall } from '../model/input-finder';
import { toFormulaValue, type SetValues } from './test-values';

/**
 * One field of the hardware values: a call the dashboard makes, as written in its formulas
 * (`label`, e.g. `getcontrollerbuttonstate('Wheel', 3)`), with the `hardwareCallKey` its test
 * value is set under, or the reason it can't be given one.
 */
export type HardwareField =
  | { readonly label: string; readonly key: string }
  | { readonly label: string; readonly key: null; readonly reason: string };

const NO_CONTEXT = {
  lookup: () => undefined,
  time: { nowMs: 0, memory: createFormulaMemory(), random: () => 0 },
  dashboard: { activeScreenName: null, rootDashboardScreenName: null, storedValues: new Map() },
  hardwareValues: new Map(),
  field: [],
};

/** A literal argument's value as the formula computes it, or why it fails. */
function argumentValue(source: string): { value: FormulaValue } | { reason: string } {
  const parsed = parseFormula(source);
  if ('error' in parsed) return { reason: parsed.error.message };
  const result = evaluateFormula(parsed, NO_CONTEXT);
  return 'error' in result ? { reason: result.error.reason } : result;
}

function hardwareField(call: HardwareCall): HardwareField {
  const label = `${call.name}(${call.arguments.join(', ')})`;
  if (findFormulaFunction(call.name)?.implementation === hardwareAction) {
    return {
      label,
      key: null,
      reason: 'An action: the editor never performs it and the call gives null.',
    };
  }
  if (!call.constantArguments) {
    return { label, key: null, reason: 'Its arguments depend on other values.' };
  }
  const values: FormulaValue[] = [];
  for (const argument of call.arguments) {
    const result = argumentValue(argument);
    if ('reason' in result) {
      return { label, key: null, reason: `Its argument ${argument} fails: ${result.reason}.` };
    }
    values.push(result.value);
  }
  return { label, key: hardwareCallKey(call.name, values) };
}

/**
 * One field per call the finder lists, in its order; calls written differently that ask for the
 * same value (`3` and `03`) share the first one's field.
 */
export function hardwareFields(calls: readonly HardwareCall[]): HardwareField[] {
  const fields: HardwareField[] = [];
  const keys = new Set<string>();
  for (const call of calls) {
    const field = hardwareField(call);
    if (field.key !== null && keys.has(field.key)) continue;
    if (field.key !== null) keys.add(field.key);
    fields.push(field);
  }
  return fields;
}

/** The live loop's hardware values: each set value under its call's key, numbers as Double. */
export function hardwareTestValues(
  set: SetValues,
  nowTicks: bigint,
): ReadonlyMap<string, FormulaValue> {
  return new Map([...set].map(([key, value]) => [key, toFormulaValue('unknown', value, nowTicks)]));
}
