import type { StandardInputType } from '../formula/standard-inputs';
import { double, int32, type FormulaValue } from '../formula/values';
import type { TestValues } from '../live/compute-screen';
import type { InputUse } from '../model/input-finder';
import {
  INPUT_CONTROLS,
  INPUT_STARTS,
  type NumberControl,
  type SliderRange,
} from './input-defaults';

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
  const start = INPUT_STARTS.get(name);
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

/** The control of a number named `name`; one the editor knows no range for has only its field. */
export function numberControl(name: string): NumberControl {
  return INPUT_CONTROLS.get(name) ?? { kind: 'field' };
}

/** `range` widened to take `value`, by whole steps so that the slider's values stay round. */
export function sliderRange({ min, max, step }: SliderRange, value: number): SliderRange {
  return {
    min: Math.min(min, Math.floor(value / step) * step),
    max: Math.max(max, Math.ceil(value / step) * step),
    step,
  };
}
