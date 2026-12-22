import type { StandardInputType } from '../formula/standard-inputs';
import { double, int32, type FormulaValue } from '../formula/values';
import type { TestValues } from '../live/compute-screen';
import type { InputUse } from '../model/input-finder';
import { DEFAULT_NUMBER_RANGE, INPUT_DEFAULTS, type NumberRange } from './input-defaults';

/** Every input missing, no cars and no hardware. */
export const NO_TEST_VALUES: TestValues = { inputs: new Map(), field: [], hardware: new Map() };

export type ControlType = 'number' | 'boolean' | 'text' | 'duration' | 'date';

export const CONTROL_TYPES: readonly ControlType[] = [
  'number',
  'boolean',
  'text',
  'duration',
  'date',
];

/** What one input's control holds. */
export type TestValue =
  | { readonly type: 'number'; readonly value: number }
  | { readonly type: 'boolean'; readonly value: boolean }
  | { readonly type: 'text'; readonly value: string }
  | { readonly type: 'duration'; readonly ticks: bigint }
  /** `now` follows the wall clock; otherwise `ticks` is a fixed DateTime. */
  | { readonly type: 'date'; readonly now: true }
  | { readonly type: 'date'; readonly now: false; readonly ticks: bigint };

/** The values the user set, by input name. An input not in it has its starting value. */
export type SetValues = ReadonlyMap<string, TestValue>;

export const NO_SET_VALUES: SetValues = new Map();

/** The control an input of this type gets; an unknown type starts as a number. */
export function controlType(type: StandardInputType | 'unknown'): ControlType {
  switch (type) {
    case 'integer':
    case 'decimal':
    case 'unknown':
      return 'number';
    default:
      return type;
  }
}

/** The value an input shows before the user sets it, or after a reset. */
export function startingValue(name: string, control: ControlType): TestValue {
  const start = INPUT_DEFAULTS.get(name)?.start;
  switch (control) {
    case 'number':
      return { type: 'number', value: typeof start === 'number' ? start : 0 };
    case 'boolean':
      return { type: 'boolean', value: false };
    case 'text':
      return { type: 'text', value: typeof start === 'string' ? start : '' };
    case 'duration':
      return { type: 'duration', ticks: 0n };
    case 'date':
      return { type: 'date', now: true };
  }
}

/** The input's value: the one the user set, else its starting value. */
export function currentValue(input: InputUse, set: SetValues): TestValue {
  return set.get(input.name) ?? startingValue(input.name, controlType(input.type));
}

/**
 * What a formula reads for `value`. Numbers are Int32 for whole-number inputs and Double for the
 * rest, unknown types included; `nowTicks` is the local wall clock for a date set to now.
 */
export function toFormulaValue(
  type: StandardInputType | 'unknown',
  value: TestValue,
  nowTicks: bigint,
): FormulaValue {
  switch (value.type) {
    case 'number':
      return type === 'integer'
        ? int32(Math.min(2147483647, Math.max(-2147483648, Math.round(value.value))))
        : double(value.value);
    case 'boolean':
    case 'text':
      return value.value;
    case 'duration':
      return { kind: 'timespan', ticks: value.ticks };
    case 'date':
      return { kind: 'date', ticks: value.now ? nowTicks : value.ticks };
  }
}

/** The live loop's test values: every listed input at its current value. */
export function testValuesFor(
  inputs: readonly InputUse[],
  set: SetValues,
  nowTicks: bigint,
): TestValues {
  return {
    ...NO_TEST_VALUES,
    inputs: new Map(
      inputs.map((input) => [
        input.name,
        toFormulaValue(input.type, currentValue(input, set), nowTicks),
      ]),
    ),
  };
}

export function setTestValue(set: SetValues, name: string, value: TestValue): SetValues {
  return new Map(set).set(name, value);
}

/** Back to the starting value, which for an unknown type also means back to a number. */
export function resetTestValue(set: SetValues, name: string): SetValues {
  const next = new Map(set);
  next.delete(name);
  return next;
}

export interface SliderSettings extends NumberRange {
  readonly step: number;
}

/**
 * The slider of a number input: its known range (else the default one) widened to take `value`,
 * so typing a value outside the range widens it, and a step of about a hundredth of the range.
 */
export function sliderSettings(
  name: string,
  type: StandardInputType | 'unknown',
  value: number,
): SliderSettings {
  const range = INPUT_DEFAULTS.get(name)?.range ?? DEFAULT_NUMBER_RANGE;
  const min = Math.min(range.min, value);
  const max = Math.max(range.max, value);
  const step = 10 ** Math.floor(Math.log10((max - min) / 100));
  return { min, max, step: type === 'integer' ? Math.max(1, step) : step };
}
