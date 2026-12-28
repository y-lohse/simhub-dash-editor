import { describe, expect, it } from 'vitest';
import { standardInputs, type StandardInputType } from '../formula/standard-inputs';
import { double } from '../formula/values';
import type { InputUse } from '../model/input-finder';
import { INPUT_CONTROLS } from './input-defaults';
import {
  controlType,
  currentValue,
  NO_SET_VALUES,
  resetTestValue,
  numberControl,
  setTestValue,
  sliderRange,
  startingValue,
  testValuesFor,
  toFormulaValue,
} from './test-values';

const input = (name: string, type: StandardInputType | 'unknown'): InputUse => ({
  name,
  type,
  uses: [],
});

const NOW = 638700000000000000n;

describe('controlType', () => {
  it.each([
    ['integer', 'number'],
    ['decimal', 'number'],
    ['unknown', 'number'],
    ['boolean', 'boolean'],
    ['text', 'text'],
    ['duration', 'duration'],
    ['date', 'date'],
  ] as const)('gives a %s input a %s control', (type, control) => {
    expect(controlType(type)).toBe(control);
  });
});

describe('startingValue', () => {
  it('is zero, false, empty text, zero duration or now', () => {
    expect(startingValue('A.B', 'number')).toEqual({ type: 'number', value: 0 });
    expect(startingValue('A.B', 'boolean')).toEqual({ type: 'boolean', value: false });
    expect(startingValue('A.B', 'text')).toEqual({ type: 'text', value: '' });
    expect(startingValue('A.B', 'duration')).toEqual({ type: 'duration', ticks: 0n });
    expect(startingValue('A.B', 'date')).toEqual({ type: 'date', now: true });
  });

  it('takes the table start for common inputs', () => {
    expect(startingValue('DataCorePlugin.GameData.Gear', 'text')).toEqual({
      type: 'text',
      value: 'N',
    });
    expect(startingValue('DataCorePlugin.GameData.Position', 'number')).toEqual({
      type: 'number',
      value: 1,
    });
  });

  it('ignores a table start of another type than the control', () => {
    expect(startingValue('DataCorePlugin.GameData.Gear', 'number')).toEqual({
      type: 'number',
      value: 0,
    });
    expect(startingValue('DataCorePlugin.GameData.Position', 'text')).toEqual({
      type: 'text',
      value: '',
    });
  });
});

describe('toFormulaValue', () => {
  it('gives whole-number inputs an Int32, rounded', () => {
    expect(toFormulaValue('integer', { type: 'number', value: 3 }, NOW)).toEqual({
      kind: 'int32',
      value: 3,
    });
    expect(toFormulaValue('integer', { type: 'number', value: 2.6 }, NOW)).toEqual({
      kind: 'int32',
      value: 3,
    });
  });

  it('keeps a whole-number input within Int32', () => {
    expect(toFormulaValue('integer', { type: 'number', value: 3e9 }, NOW)).toEqual({
      kind: 'int32',
      value: 2147483647,
    });
    expect(toFormulaValue('integer', { type: 'number', value: -3e9 }, NOW)).toEqual({
      kind: 'int32',
      value: -2147483648,
    });
  });

  it('gives decimal and unknown inputs a Double', () => {
    expect(toFormulaValue('decimal', { type: 'number', value: 3 }, NOW)).toEqual({
      kind: 'double',
      value: 3,
    });
    expect(toFormulaValue('unknown', { type: 'number', value: 2.5 }, NOW)).toEqual({
      kind: 'double',
      value: 2.5,
    });
  });

  it('passes true/false and text as they are', () => {
    expect(toFormulaValue('boolean', { type: 'boolean', value: true }, NOW)).toBe(true);
    expect(toFormulaValue('unknown', { type: 'boolean', value: false }, NOW)).toBe(false);
    expect(toFormulaValue('text', { type: 'text', value: 'R' }, NOW)).toBe('R');
  });

  it('gives a duration as TimeSpan ticks', () => {
    expect(toFormulaValue('duration', { type: 'duration', ticks: 834560000n }, NOW)).toEqual({
      kind: 'timespan',
      ticks: 834560000n,
    });
  });

  it('gives a date its own ticks, or the clock when set to now', () => {
    expect(toFormulaValue('date', { type: 'date', now: false, ticks: 5n }, NOW)).toEqual({
      kind: 'date',
      ticks: 5n,
    });
    expect(toFormulaValue('date', { type: 'date', now: true }, NOW)).toEqual({
      kind: 'date',
      ticks: NOW,
    });
  });
});

describe('testValuesFor', () => {
  const inputs = [
    input('DataCorePlugin.GameData.SpeedKmh', 'decimal'),
    input('DataCorePlugin.GameData.Gear', 'text'),
    input('DataCorePlugin.GameData.CurrentLap', 'integer'),
    input('DataCorePlugin.CurrentDateTime', 'date'),
    input('GameRawData.Flag', 'unknown'),
  ];

  it('gives every listed input its starting value until one is set', () => {
    const values = testValuesFor(inputs, NO_SET_VALUES, NOW);
    expect([...values.inputs]).toEqual([
      ['DataCorePlugin.GameData.SpeedKmh', { kind: 'double', value: 0 }],
      ['DataCorePlugin.GameData.Gear', 'N'],
      ['DataCorePlugin.GameData.CurrentLap', { kind: 'int32', value: 0 }],
      ['DataCorePlugin.CurrentDateTime', { kind: 'date', ticks: NOW }],
      ['GameRawData.Flag', { kind: 'double', value: 0 }],
    ]);
    expect(values.field).toEqual([]);
    expect(values.hardware.size).toBe(0);
  });

  it('uses the values the user set, including a changed type', () => {
    let set = setTestValue(NO_SET_VALUES, 'DataCorePlugin.GameData.SpeedKmh', {
      type: 'number',
      value: 212.5,
    });
    set = setTestValue(set, 'GameRawData.Flag', { type: 'boolean', value: true });
    const values = testValuesFor(inputs, set, NOW).inputs;
    expect(values.get('DataCorePlugin.GameData.SpeedKmh')).toEqual({
      kind: 'double',
      value: 212.5,
    });
    expect(values.get('GameRawData.Flag')).toBe(true);
    expect(values.get('DataCorePlugin.GameData.Gear')).toBe('N');
  });

  it('ignores values set for inputs the dashboard no longer lists', () => {
    const set = setTestValue(NO_SET_VALUES, 'Other.Input', { type: 'text', value: 'x' });
    expect(testValuesFor(inputs, set, NOW).inputs.has('Other.Input')).toBe(false);
  });
});

describe('setting and resetting', () => {
  const flag = input('GameRawData.Flag', 'unknown');

  it('sets one input without changing the previous values', () => {
    const first = setTestValue(NO_SET_VALUES, 'A.B', { type: 'number', value: 1 });
    const second = setTestValue(first, 'A.C', { type: 'number', value: 2 });
    expect([...first.keys()]).toEqual(['A.B']);
    expect([...second.keys()]).toEqual(['A.B', 'A.C']);
  });

  it('resets one input to its starting value, type included', () => {
    let set = setTestValue(NO_SET_VALUES, flag.name, { type: 'text', value: 'yellow' });
    set = setTestValue(set, 'A.B', { type: 'number', value: 1 });
    expect(currentValue(flag, set)).toEqual({ type: 'text', value: 'yellow' });
    const reset = resetTestValue(set, flag.name);
    expect(currentValue(flag, reset)).toEqual({ type: 'number', value: 0 });
    expect([...reset.keys()]).toEqual(['A.B']);
    expect(set.has(flag.name)).toBe(true);
  });
});

describe('an input that leaves the dashboard and comes back', () => {
  it('has the value the user set for it again', () => {
    const speed = input('Speed', 'decimal');
    const set = setTestValue(NO_SET_VALUES, 'Speed', { type: 'number', value: 42 });
    expect(testValuesFor([], set, 0n).inputs.size).toBe(0);
    expect(testValuesFor([speed], set, 0n).inputs.get('Speed')).toEqual(double(42));
  });
});

const numberInputs = standardInputs.filter(({ type }) => type === 'integer' || type === 'decimal');
const zeroOrOne = standardInputs.filter(({ description }) => description.includes('(0/1)'));

describe('number controls', () => {
  it('has a control chosen for every standard number input', () => {
    const missing = numberInputs.filter(({ fullName }) => !INPUT_CONTROLS.has(fullName));
    expect(missing.map(({ name }) => name)).toEqual([]);
  });

  it('chooses controls only for standard number inputs', () => {
    const names = new Set(numberInputs.map(({ fullName }) => fullName));
    expect([...INPUT_CONTROLS.keys()].filter((name) => !names.has(name))).toEqual([]);
  });

  it('gives every input described as 0/1 a switch', () => {
    expect(zeroOrOne.length).toBeGreaterThan(20);
    const others = zeroOrOne.filter(({ fullName }) => numberControl(fullName).kind !== 'switch');
    expect(others.map(({ name }) => name)).toEqual([]);
  });

  it('starts every slider within its range and on one of its steps', () => {
    for (const { fullName } of numberInputs) {
      const control = numberControl(fullName);
      if (control.kind !== 'slider') continue;
      const start = startingValue(fullName, 'number');
      expect(start.type).toBe('number');
      if (start.type !== 'number') continue;
      expect(start.value, fullName).toBeGreaterThanOrEqual(control.min);
      expect(start.value, fullName).toBeLessThanOrEqual(control.max);
      const steps = (start.value - control.min) / control.step;
      expect(steps, fullName).toBeCloseTo(Math.round(steps), 6);
    }
  });

  it('gives an input it does not know only the number field', () => {
    expect(numberControl('GameRawData.Flag')).toEqual({ kind: 'field' });
  });
});

describe('sliderRange', () => {
  const brake = { min: 0, max: 1200, step: 1 };

  it('is the range itself for a value within it', () => {
    expect(sliderRange(brake, 600)).toEqual(brake);
  });

  it('widens to take a value outside it, by whole steps', () => {
    expect(sliderRange(brake, 2500)).toEqual({ min: 0, max: 2500, step: 1 });
    expect(sliderRange({ min: 0, max: 20000, step: 50 }, -120)).toEqual({
      min: -150,
      max: 20000,
      step: 50,
    });
    expect(sliderRange({ min: 0, max: 20000, step: 50 }, 20010).max).toBe(20050);
  });
});
