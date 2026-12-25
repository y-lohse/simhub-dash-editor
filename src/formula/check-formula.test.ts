import { describe, expect, it } from 'vitest';
import { checkFormula, partOf } from './check-formula';
import { evaluateFormula } from './evaluate-formula';
import type { FormulaContext } from './formula-context';
import { createFormulaMemory } from './formula-memory';
import { parseFormula } from './parse-formula';

/** Each mark as its severity and the text it covers. */
const marked = (source: string, variables: readonly string[] = []) =>
  checkFormula(source, variables).map(({ severity, from, to }) => [
    severity,
    source.slice(from, to),
    from,
  ]);

const only = (source: string, variables: readonly string[] = []) => {
  const marks = checkFormula(source, variables);
  expect(marks).toHaveLength(1);
  const [mark] = marks;
  if (!mark) throw new Error('No mark');
  return mark;
};

describe('errors', () => {
  it.each([
    ['(1 + 2', 0, 1, 'This “(” has no matching “)”', true],
    ['abs(1', 3, 4, 'This “(” has no matching “)”', true],
    ["1 + 'ab", 4, 5, 'no closing quote', true],
    ['1 + [Name', 4, 5, 'no closing “]”', true],
    ['1 + #2008', 4, 5, 'no closing “#”', true],
    ['1 +', 3, 3, 'Something is missing', true],
    ['1 +  ', 5, 5, 'Something is missing', true],
    ['1 + * 2', 4, 5, '“*” cannot stand here', false],
    ['1 2', 2, 3, '“2” follows a complete value', false],
    ['1) + 2', 1, 2, 'no matching “(”', false],
    ['1 + @', 4, 5, '“@” is not used', false],
    ['1 + 🚗', 4, 6, '“🚗” is not used', false],
    ['é + 1', 0, 1, '“é” is not used', false],
    ["'é🚗' 2", 6, 7, 'follows a complete value', false],
    ['1 +\n2 3', 6, 7, 'follows a complete value', false],
    ["'a\nb'", 2, 2, 'cannot hold a line break', false],
  ])('marks the syntax error of %j', (source, from, to, message, unfinished) => {
    const mark = only(source);
    expect(mark).toMatchObject({ severity: 'error', from, to, unfinished });
    expect(mark.message).toContain(message);
  });

  it('marks an unknown function on its name and offers a near one', () => {
    expect(marked('1 + rond(2, 0)')).toEqual([['error', 'rond', 4]]);
    expect(only('rond(2, 0)').message).toBe('Unknown function: rond. Did you mean round?');
    expect(only('zzz()').message).toBe('Unknown function: zzz. Find it in the Reference tab.');
    expect(only('int(1)').message).not.toContain('Did you mean');
  });

  it('marks a wrong number of arguments on the name and says what to do', () => {
    expect(marked('1 + round(2)')).toEqual([['error', 'round', 4]]);
    expect(only('round(2)').message).toBe('round takes 2 arguments, not 1. Add 1.');
    expect(only('abs(1, 2, 3)').message).toBe('abs takes 1 argument, not 3. Remove 2.');
    expect(only('in(1)').message).toBe('in takes at least 2 arguments, not 1. Add 1.');
  });

  it('marks an unknown driver field', () => {
    expect(marked('driverbestlpa(1)')).toEqual([['error', 'driverbestlpa', 0]]);
    expect(only('driverbestlpa(1)').message).toContain('Did you mean driverbestlap?');
  });

  it('marks several problems at once, in the order of the text', () => {
    expect(marked('foo([SpedKmh]) +\nround(1) + bar()')).toEqual([
      ['error', 'foo', 0],
      ['hint', '[SpedKmh]', 4],
      ['error', 'round', 17],
      ['error', 'bar', 28],
    ]);
  });

  it('keeps marking names while the formula is incomplete', () => {
    expect(marked('foo([SpedKmh], ')).toEqual([
      ['error', 'foo', 0],
      ['error', '(', 3],
      ['hint', '[SpedKmh]', 4],
    ]);
  });

  it('finds nothing in an empty formula or in a sound one', () => {
    expect(checkFormula('', [])).toEqual([]);
    expect(checkFormula(' \n\t', [])).toEqual([]);
    expect(
      checkFormula(
        "if([SpeedKmh] > 1 and not false,\r\n\tRpms + abs(-1), 'foo( [x] \\' round(')",
        [],
      ),
    ).toEqual([]);
  });
});

describe('hints', () => {
  it('names SpeedKmh for [SpedKmh]', () => {
    const mark = only('[SpedKmh]');
    expect(mark).toMatchObject({ severity: 'hint', from: 0, to: 9 });
    expect(mark.message).toBe('SpedKmh is not a standard input. Did you mean [SpeedKmh]?');
  });

  it.each([
    ['[speedkmh]', 'Did you mean [SpeedKmh]?'],
    ['SpedKmh', 'Did you mean [SpeedKmh]?'],
    ["prop('SpedKmh')", 'Did you mean [SpeedKmh]?'],
    ['[DataCorePlugin.GameData.SpedKmh]', 'Did you mean [DataCorePlugin.GameData.SpeedKmh]?'],
    ['[MyPlugin.Value]', 'Fine if a plugin provides it; else check the name.'],
    ['[Sector9Time]', 'Fine if a plugin provides it'],
    ['[Sp]', 'Fine if a plugin provides it'],
  ])('hints at %j', (source, message) => {
    const mark = only(source);
    expect(mark.severity).toBe('hint');
    expect(mark.message).toContain(message);
  });

  it('does not read a computed name of prop', () => {
    expect(checkFormula("prop('Sped' + 'Kmh')", [])).toEqual([]);
    expect(checkFormula("lcase('SpedKmh')", [])).toEqual([]);
  });

  it('knows the variables of the file, whatever their case', () => {
    expect(checkFormula('[variable.Fuel] + [Variable.fuel]', ['FUEL'])).toEqual([]);
    expect(only('[variable.Fule]', ['Fuel']).message).toBe(
      'variable.Fule is read but never defined. Did you mean [variable.Fuel]?',
    );
    expect(only("prop('variable.Other')", ['Fuel'])).toMatchObject({ severity: 'hint' });
  });
});

describe('what the evaluator accepts', () => {
  it.each([
    'IF(1 > 0, ABS(-1), 0)',
    '[abs](1)',
    'isnull([nothing], 1)',
    'DriverBestLap(1)',
    "'[x' + 'foo('",
    '#1/1/2026# > #1/1/2025#',
    '((1))*(2)',
  ])('has no error in %j', (source) => {
    const parsed = parseFormula(source);
    expect('error' in parsed).toBe(false);
    expect(checkFormula(source, []).filter((mark) => mark.severity === 'error')).toEqual([]);
  });
});

const empty: FormulaContext = {
  lookup: () => undefined,
  time: { nowMs: 0, memory: createFormulaMemory(), random: () => 0 },
  dashboard: { activeScreenName: null, rootDashboardScreenName: null, storedValues: new Map() },
  hardwareValues: new Map(),
  field: [],
};

describe('the part that failed', () => {
  it.each([
    ['1 + [a] * 2', '[a] * 2'],
    ['[a] * 2 + 1', '[a] * 2'],
    ['([a] + 1) * 2', '[a] + 1'],
    ['2 * ([a] + 1)', '[a] + 1'],
    ['1 + (([a] * 2))', '[a] * 2'],
    ['((1) + (2)) * [a]', '((1) + (2)) * [a]'],
    ['max(1, sqrt(0 - 1)) ', 'max(1, sqrt(0 - 1))'],
    ['1 + abs([a] * 1)', '[a] * 1'],
    ['1 + -[a]', '-[a]'],
    ['1 +\r\n\t[a] * 2', '[a] * 2'],
    ['if(true, 1.0 / 0, 1)', '1.0 / 0'],
  ])('of %j is %j', (source, part) => {
    const parsed = parseFormula(source);
    if ('error' in parsed) throw new Error('Does not parse');
    let found = '';
    evaluateFormula(parsed, empty, (node) => {
      const { from, to } = partOf(source, node);
      found = source.slice(from, to);
    });
    expect(found).toBe(part);
  });
});
