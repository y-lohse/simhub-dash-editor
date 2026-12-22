import { describe, expect, it } from 'vitest';
import { double, int32, int64, single, type FormulaValue } from '../formula/values';
import { formatVariableValue, sameVariableGroups, variableGroups } from './variable-display';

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

describe('variableGroups', () => {
  const outer = 'Main.djson › Race › WidgetItem "outer"';
  const inner = `${outer} › Outer.djson › screen 1 › WidgetItem "inner"`;

  it("lists the file's variables, then each widget instance's, each with its problems", () => {
    expect(
      variableGroups('Main.djson', {
        values: new Map<string, FormulaValue>([
          ['Doubled', int32(6)],
          ['Broken', null],
        ]),
        problems: [
          { file: 'Main.djson', variable: 'broken', reason: 'syntax error' },
          { file: 'Main.djson', variable: 'Broken', reason: 'second' },
          { file: 'Outer.djson', variable: 'Level', reason: 'in outer', widget: outer },
        ],
        widgets: new Map([
          ['0', { label: outer, values: new Map([['Level', int32(3)]]) }],
          ['0/1', { label: inner, values: new Map([['Deep', 'x']]) }],
        ]),
      }),
    ).toEqual([
      {
        key: '',
        title: 'Main.djson',
        variables: [
          { name: 'Doubled', value: '6', problems: [] },
          { name: 'Broken', value: 'null', problems: ['syntax error', 'second'] },
        ],
      },
      {
        key: '0',
        title: outer,
        variables: [{ name: 'Level', value: '3', problems: ['in outer'] }],
      },
      { key: '0/1', title: inner, variables: [{ name: 'Deep', value: '"x"', problems: [] }] },
    ]);
  });

  it('leaves out files and instances without variables', () => {
    expect(
      variableGroups('Main.djson', {
        values: new Map(),
        problems: [],
        widgets: new Map([
          ['0', { label: outer, values: new Map() }],
          ['1', { label: inner, values: new Map([['Deep', true]]) }],
        ]),
      }),
    ).toEqual([
      { key: '1', title: inner, variables: [{ name: 'Deep', value: 'true', problems: [] }] },
    ]);
  });
});

describe('sameVariableGroups', () => {
  const groups = (value: string, problems: string[] = []) => [
    { key: '', title: 'Main.djson', variables: [{ name: 'A', value, problems }] },
  ];

  it('tells whether anything shown changed', () => {
    expect(sameVariableGroups(groups('1'), groups('1'))).toBe(true);
    expect(sameVariableGroups(groups('1'), groups('2'))).toBe(false);
    expect(sameVariableGroups(groups('1'), groups('1', ['failed']))).toBe(false);
    expect(sameVariableGroups(groups('1'), [])).toBe(false);
  });
});
