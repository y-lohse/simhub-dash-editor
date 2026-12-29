import { describe, expect, it } from 'vitest';
import { double, int32, int64, single, type FormulaValue } from '../formula/values';
import type { ScreenVariables } from '../live/compute-screen';
import type { VariableProblem } from '../live/dashboard-variables';
import {
  formatVariableValue,
  sameProblems,
  shownFileProblems,
  variableReasons,
} from './variable-display';

describe('formatVariableValue', () => {
  it.each<[FormulaValue, string]>([
    [null, 'null'],
    [true, 'true'],
    [false, 'false'],
    ['Box', '"Box"'],
    ['', '""'],
    ['null', '"null"'],
    [int32(-42), '-42'],
    [int64(9007199254740993n), '9007199254740993'],
    [double(12.5), '12.5'],
    [double(0.1 + 0.2), '0.3'],
    [single(0.1), '0.1'],
    [{ kind: 'decimal', coefficient: 12345n, scale: 3 }, '12.345'],
    [{ kind: 'timespan', ticks: 834_560_000n }, '1:23.456'],
    [{ kind: 'timespan', ticks: -15_000_000n }, '-0:01.500'],
    [{ kind: 'date', ticks: 639_020_079_304_560_000n }, '2025-12-22 13:45:30'],
  ])('shows %o as %s', (value, text) => {
    expect(formatVariableValue(value)).toBe(text);
  });
});

const problem = (reason: string, widget?: string): VariableProblem => ({
  file: 'Main.djson',
  variable: 'A',
  reason,
  ...(widget !== undefined && { widget }),
});
const variables = (...problems: VariableProblem[]): ScreenVariables => ({
  values: new Map(),
  problems,
  widgets: new Map(),
});

describe('shownFileProblems', () => {
  it("lists the file's problems, the layer screens' included, without the widgets'", () => {
    expect(
      shownFileProblems(variables(problem('own'), problem('in a widget', 'widget')), [
        variables(problem('below')),
        variables(problem('above'), problem('in a layer widget', 'widget')),
      ]),
    ).toEqual([problem('own'), problem('below'), problem('above')]);
  });
});

describe('sameProblems', () => {
  it('tells whether a problem changed', () => {
    expect(sameProblems([problem('a')], [problem('a')])).toBe(true);
    expect(sameProblems([problem('a')], [problem('b')])).toBe(false);
    expect(sameProblems([problem('a')], [])).toBe(false);
  });
});

describe('variableReasons', () => {
  it('gives every reason of the variable of that file, whatever the case of its name', () => {
    const of = (file: string, variable: string, reason: string) => ({ file, variable, reason });
    const problems = [
      of('Main.djson', 'Speed', 'a'),
      of('Main.djson', 'speed', 'b'),
      of('Main.djson', 'Gear', 'c'),
      of('Widget.djson', 'Speed', 'd'),
    ];
    expect(variableReasons(problems, 'Main.djson', 'SPEED')).toEqual(['a', 'b']);
    expect(variableReasons(problems, 'Main.djson', 'Rpm')).toEqual([]);
  });
});
