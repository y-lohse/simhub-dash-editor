import { expect, it, vi } from 'vitest';
import { evaluateFormula, type EvaluationResult, type FormulaContext } from './evaluate-formula';
import { createFormulaMemory } from './formula-memory';
import { parseFormula } from './parse-formula';
import { testFormulaContext } from './test-fixtures/formula-context';
import { double, int32, type FormulaValue } from './values';

function expectFailure(result: EvaluationResult, reason: RegExp): void {
  if (!('error' in result)) throw new Error('Expected an evaluation failure');
  expect(result.error.position).toBe(0);
  expect(result.error.reason).toMatch(reason);
}

function formula(source: string) {
  const parsed = parseFormula(source);
  if ('error' in parsed) throw new Error(parsed.error.message);
  return (inputs: FormulaContext) => evaluateFormula(parsed, inputs);
}

function binding(random: () => number = () => 0) {
  let memory = createFormulaMemory();
  const values = new Map<string, FormulaValue>();
  return {
    values,
    reset: () => {
      memory = createFormulaMemory();
    },
    at: (nowMs: number, run: ReturnType<typeof formula>) =>
      run(
        testFormulaContext({
          lookup: (name) => values.get(name.replace('DataCorePlugin.GameData.', '')),
          time: { nowMs, memory, random },
        }),
      ),
  };
}

it('alternates each blink half-period, gates output, and resets with new binding memory', () => {
  const run = formula("blink('shift', 10, Enabled)");
  const b = binding();
  b.values.set('Enabled', false);
  expect(b.at(90, run)).toEqual({ value: false });
  b.values.set('Enabled', true);
  for (const [now, value] of [
    [103, true],
    [112, true],
    [113, false],
    [114, false],
    [122, false],
    [123, true],
    [124, true],
  ] as const)
    expect(b.at(now, run)).toEqual({ value });
  b.values.set('Enabled', false);
  expect(b.at(125, run)).toEqual({ value: false });
  b.values.set('Enabled', true);
  expect(b.at(134, run)).toEqual({ value: false });
  b.reset();
  expect(b.at(134, run)).toEqual({ value: true });
});

it('synchronizes the same case-sensitive blink name within a binding only', () => {
  const b = binding();
  const run = formula("blink('shift', 10, true)");
  expect(b.at(100, run)).toEqual({ value: true });
  expect(b.at(111, formula("BLINK('shift', 10, true)"))).toEqual({ value: false });
  expect(b.at(111, formula("blink('Shift', 10, true)"))).toEqual({ value: true });
  expect(binding().at(111, run)).toEqual({ value: true });
});

it.each([
  ['changed', 1, 2, true],
  ['isincreasing', 1, 2, false],
  ['isdecreasing', 2, 1, false],
] as const)('%s times the latest change and seeds again on reset', (name, a, next, onReturn) => {
  const run = formula(`${name}(10, Input, Reset)`);
  const b = binding();
  b.values.set('Input', int32(a));
  expect(b.at(100, run)).toEqual({ value: false });
  expect(b.at(109, run)).toEqual({ value: false });
  b.values.set('Input', int32(next));
  expect(b.at(110, run)).toEqual({ value: true });
  b.values.set('Input', int32(a));
  expect(b.at(114, run)).toEqual({ value: onReturn });
  expect(b.at(115, run)).toEqual({ value: onReturn });
  b.values.set('Input', int32(next));
  expect(b.at(119, run)).toEqual({ value: true });
  expect(b.at(128, run)).toEqual({ value: true });
  expect(b.at(129, run)).toEqual({ value: false });
  expect(b.at(130, run)).toEqual({ value: false });
  b.values.set('Input', int32(a));
  expect(b.at(133, run)).toEqual({ value: onReturn });
  b.values.set('Input', int32(next));
  expect(b.at(134, run)).toEqual({ value: true });
  b.values.set('Reset', true);
  expect(b.at(135, run)).toEqual({ value: false });
  b.values.set('Input', int32(a));
  expect(b.at(136, run)).toEqual({ value: false });
  b.values.set('Reset', false);
  expect(b.at(137, run)).toEqual({ value: false });
  b.values.set('Input', int32(next));
  expect(b.at(138, run)).toEqual({ value: true });
  b.reset();
  expect(b.at(139, run)).toEqual({ value: false });
});

it.each([
  ['changed', 1, 2],
  ['isincreasing', 1, 2],
  ['isdecreasing', 2, 1],
] as const)(
  '%s keys by trimmed argument spelling, not value, tree shape, or call position',
  (name, a, next) => {
    const run = formula(`${name}(10, [Input])`);
    const b = binding();
    b.values.set('Input', int32(a));
    expect(b.at(3, run)).toEqual({ value: false });
    b.values.set('Input', int32(next));
    expect(b.at(4, run)).toEqual({ value: true });
    expect(b.at(5, formula(`true and ${name}(10,  [Input] )`))).toEqual({ value: true });
    expect(b.at(5, formula(`${name}(10, Input)`))).toEqual({ value: false });
    expect(b.at(5, formula(`${name}(10, ([Input]))`))).toEqual({ value: false });
    expect(binding().at(5, run)).toEqual({ value: false });
    expect(b.at(13, run)).toEqual({ value: true });
    expect(b.at(14, run)).toEqual({ value: false });
    expect(b.at(15, run)).toEqual({ value: false });
  },
);

it.each([
  ['changed', 1],
  ['isincreasing', 1],
  ['isdecreasing', -1],
] as const)('%s extends an active window on another qualifying move', (name, step) => {
  const run = formula(`${name}(Delay, Input)`);
  const b = binding();
  b.values.set('Delay', int32(10));
  b.values.set('Input', int32(0));
  expect(b.at(100, run)).toEqual({ value: false });
  b.values.set('Input', int32(step));
  expect(b.at(105, run)).toEqual({ value: true });
  b.values.set('Input', int32(2 * step));
  expect(b.at(110, run)).toEqual({ value: true });
  expect(b.at(115, run)).toEqual({ value: true });
  expect(b.at(119, run)).toEqual({ value: true });
  expect(b.at(120, run)).toEqual({ value: false });
  expect(b.at(121, run)).toEqual({ value: false });
  b.values.set('Delay', int32(0));
  b.values.set('Input', int32(3 * step));
  expect(b.at(122, run)).toEqual({ value: false });
});

it('keeps separate changed histories for two arguments in a copied parse result', () => {
  const parsed = structuredClone(parseFormula('changed(10, [Input]) != changed(10, Other)'));
  if ('error' in parsed) throw new Error(parsed.error.message);
  const run = (inputs: FormulaContext) => evaluateFormula(parsed, inputs);
  const b = binding();
  b.values.set('Input', int32(1));
  b.values.set('Other', int32(2));
  expect(b.at(0, run)).toEqual({ value: false });
  b.values.set('Input', int32(3));
  expect(b.at(1, run)).toEqual({ value: true });
  b.values.set('Other', int32(4));
  expect(b.at(2, run)).toEqual({ value: false });
});

it('does not share samples across change detectors or collapse types and nulls', () => {
  const changed = formula('changed(10, Input)');
  const increasing = formula('isincreasing(10, Input)');
  const b = binding();
  b.values.set('Input', int32(7));
  expect(b.at(10, changed)).toEqual({ value: false });
  b.values.set('Input', int32(8));
  expect(b.at(11, increasing)).toEqual({ value: false });
  expect(b.at(11, changed)).toEqual({ value: true });
  b.values.set('Input', double(8));
  expect(b.at(13, changed)).toEqual({ value: true });
  expect(b.at(22, changed)).toEqual({ value: true });
  expect(b.at(23, changed)).toEqual({ value: false });
  b.values.set('Input', null);
  expect(b.at(24, changed)).toEqual({ value: true });
  expect(b.at(24, increasing)).toEqual({ value: false });
  expect(b.at(33, changed)).toEqual({ value: true });
  expect(b.at(34, changed)).toEqual({ value: false });
});

it('compares samples by value without losing Int64 or Decimal precision', () => {
  const b = binding();
  const run = formula('changed(10, Input)');
  for (const [now, input, value] of [
    [10, { kind: 'int64', value: 9007199254740992n }, false],
    [11, { kind: 'int64', value: 9007199254740993n }, true],
    [21, { kind: 'int64', value: 9007199254740993n }, false],
    [22, { kind: 'decimal', coefficient: 12n, scale: 1 }, true],
    [32, { kind: 'decimal', coefficient: 120n, scale: 2 }, false],
    [33, { kind: 'decimal', coefficient: 121n, scale: 2 }, true],
  ] satisfies [number, FormulaValue, boolean][]) {
    b.values.set('Input', input);
    expect(b.at(now, run)).toEqual({ value });
  }
});

it('returns elapsed milliseconds modulo the timer period and resets with new memory', () => {
  const run = formula('loopingtimer(10)');
  const b = binding();
  for (const [now, elapsed] of [
    [103, 0],
    [112, 9],
    [113, 0],
    [114, 1],
    [122, 9],
    [123, 0],
    [124, 1],
    [146, 3],
  ] as const)
    expect(b.at(now, run)).toEqual({ value: double(elapsed) });
  expect(binding().at(146, run)).toEqual({ value: double(0) });
  b.reset();
  expect(b.at(146, run)).toEqual({ value: double(0) });
});

it('keeps independent timer and scroll tracks for separately reached calls', () => {
  const output = formula(
    "Left ? ('' + loopingtimer(10) + scroll('ABC', 2, 10)) : ('' + loopingtimer(10) + scroll('ABC', 2, 10))",
  );
  const b = binding();
  b.values.set('Left', true);
  expect(b.at(100, output)).toEqual({ value: '0AB' });
  b.values.set('Left', false);
  expect(b.at(111, output)).toEqual({ value: '0AB' });
  b.values.set('Left', true);
  expect(b.at(112, output)).toEqual({ value: '2BC' });
});

it('rotates scroll at each character boundary, wraps with the default gap, and restarts on text changes', () => {
  const run = formula('scroll(Text, 2, 10)');
  const b = binding();
  b.values.set('Text', 'ABC');
  for (const [now, value] of [
    [103, 'AB'],
    [112, 'AB'],
    [113, 'BC'],
    [114, 'BC'],
    [122, 'BC'],
    [123, 'C '],
    [124, 'C '],
    [132, 'C '],
    [133, ' A'],
    [134, ' A'],
    [142, ' A'],
    [143, 'AB'],
    [144, 'AB'],
    [155, 'BC'],
  ] as const)
    expect(b.at(now, run)).toEqual({ value });
  const other = binding();
  other.values.set('Text', 'ABC');
  expect(other.at(155, run)).toEqual({ value: 'AB' });
  b.values.set('Text', 'XYZ');
  expect(b.at(156, run)).toEqual({ value: 'XY' });
  b.values.set('Text', 'ABC');
  expect(b.at(157, run)).toEqual({ value: 'AB' });
  expect(b.at(166, run)).toEqual({ value: 'AB' });
  expect(b.at(167, run)).toEqual({ value: 'BC' });
  expect(b.at(168, run)).toEqual({ value: 'BC' });
  b.reset();
  expect(b.at(168, run)).toEqual({ value: 'AB' });
});

it('uses the fourth scroll argument as the gap, and leaves fitting text alone', () => {
  const run = formula("scroll('ABC', 2, 10, '-')");
  const b = binding();
  expect(b.at(103, run)).toEqual({ value: 'AB' });
  expect(b.at(122, run)).toEqual({ value: 'BC' });
  expect(b.at(123, run)).toEqual({ value: 'C-' });
  expect(b.at(124, run)).toEqual({ value: 'C-' });
  expect(b.at(132, run)).toEqual({ value: 'C-' });
  expect(b.at(133, run)).toEqual({ value: '-A' });
  expect(b.at(134, run)).toEqual({ value: '-A' });
  expect(b.at(142, run)).toEqual({ value: '-A' });
  expect(b.at(143, run)).toEqual({ value: 'AB' });
  expect(b.at(144, run)).toEqual({ value: 'AB' });
  expect(b.at(144, formula("scroll('ABC', 3, 10)"))).toEqual({ value: 'ABC' });
  expect(b.at(144, formula("scroll('ABC', 0, 10)"))).toEqual({ value: '' });
});

it('draws a new random sample on every call, even at the same time', () => {
  const random = vi
    .fn<() => number>()
    .mockReturnValueOnce(0)
    .mockReturnValueOnce(0.249)
    .mockReturnValueOnce(0.25)
    .mockReturnValueOnce(0.99)
    .mockReturnValue(0.5);
  const run = formula('rand(4)');
  const b = binding(random);
  for (const [time, result] of [
    [100, 0],
    [100, 0],
    [101, 1],
    [101, 3],
  ] as const) {
    expect(b.at(time, run)).toEqual({ value: int32(result) });
  }
  expect(b.at(102, formula('rand(0)'))).toEqual({ value: int32(0) });
  expect(random).toHaveBeenCalledTimes(5);
});

it.each([
  "blink('x', 1, false)",
  'changed(1, X)',
  'isincreasing(1, X)',
  'isdecreasing(1, X)',
  'loopingtimer(1)',
  "scroll('ABC', 2, 1)",
  'rand(1)',
])('%s fails clearly without a valid time', (source) => {
  expectFailure(binding().at(NaN, formula(source)), /requires a finite, non-negative formula time/);
  expectFailure(binding().at(-1, formula(source)), /requires a finite, non-negative formula time/);
});

it.each([
  ["blink('x', 0, true)", /positive milliseconds/],
  ['changed(-1, X)', /non-negative milliseconds/],
  ["changed(1, X, 'oops')", /reset must convert/],
  ['loopingtimer(0)', /positive milliseconds/],
  ["scroll('ABC', -1, 1)", /non-negative Int32/],
  ["scroll('ABC', 2, 0)", /positive milliseconds/],
] as const)('%s reports a positioned input error', (source, reason) => {
  expectFailure(binding().at(0, formula(source)), reason);
});

it('rejects invalid random bounds and samples without falling back to real randomness', () => {
  expectFailure(binding(() => 0).at(0, formula('rand(-1)')), /non-negative Int32/);
  expectFailure(binding(() => 1).at(0, formula('rand(4)')), /\[0, 1\)/);
});
