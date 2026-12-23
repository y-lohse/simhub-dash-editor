import { describe, expect, it } from 'vitest';
import { formatNumber } from './display-number';
import { formatDateTime, formatDuration } from './display-temporal';
import {
  referenceEntries,
  type CallEntry,
  type FormatCodeEntry,
  type FormatTarget,
  type OperatorEntry,
} from './function-reference';
import { acceptsArgumentCount, findFormulaFunction, functionTable } from './function-table';
import { driverFieldNames, driverSectorSeriesNames } from './leaderboard-functions';
import { operatorSpellings } from './parse-formula';
import { double, int32, isProblem } from './values';

const calls = referenceEntries.filter((entry): entry is CallEntry => entry.form === 'call');
const operators = referenceEntries.filter(
  (entry): entry is OperatorEntry => entry.form === 'operator',
);
const formatCodes = referenceEntries.filter(
  (entry): entry is FormatCodeEntry => entry.form === 'format code',
);
const sorted = (values: Iterable<string>) => [...values].sort();

describe('function reference completeness', () => {
  it('has exactly one entry per function, leaderboard field and sector series', () => {
    const expected = [
      ...functionTable.filter((entry) => entry.match === 'exact').map((entry) => entry.name),
      ...driverFieldNames.map((field) => `driver${field}`),
      ...driverSectorSeriesNames.map((series) => `driversector${series}`),
    ];
    expect(sorted(calls.map((entry) => entry.name))).toEqual(sorted(expected));
  });

  it('gives every entry its own name', () => {
    const names = referenceEntries.map((entry) => entry.name);
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });

  it.each(calls.map((entry) => [entry.name, entry] as const))(
    '%s takes the counts of the function table',
    (name, entry) => {
      const found = findFormulaFunction(name);
      if (!found) throw new Error(`No function ${name}`);
      const required = entry.arguments.filter((argument) => !argument.optional).length;
      const repeats = entry.arguments.some((argument) => argument.repeats);
      expect(entry.arguments.slice(0, required).every((argument) => !argument.optional)).toBe(true);
      for (let count = 0; count <= 12; count++) {
        expect([count, acceptsArgumentCount(found.counts, count)]).toEqual([
          count,
          count >= required && (repeats || count <= entry.arguments.length),
        ]);
      }
    },
  );

  it.each([1, 2] as const)('has one entry for each operator with %i operands', (operands) => {
    const spellings = operators
      .filter((entry) => entry.operands === operands)
      .flatMap((entry) => entry.spellings);
    expect(sorted(spellings)).toEqual(
      sorted(operands === 1 ? operatorSpellings.unary : operatorSpellings.binary),
    );
  });

  it('has one entry for the conditional operator', () => {
    const conditional = operators.filter((entry) => entry.operands === 3);
    expect(conditional.map((entry) => entry.spellings)).toEqual([['?', ':']]);
  });
});

const letters = Array.from('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ');
const punctuation = Array.from('0!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~‰');
/** 2026-12-23 14:05:09.1234567 as ticks. */
const dateTicks = 639_330_246_091_234_567n;
const durationTicks = 937_091_234_567n;

function codesOf(target: FormatTarget, alone: boolean) {
  return formatCodes
    .filter((entry) => entry.alone === alone && entry.formats.includes(target))
    .flatMap((entry) => entry.codes);
}

/** Each expected list is what the formatter itself treats as a code. */
describe('function reference format codes', () => {
  it.each<[string, FormatTarget, boolean, readonly string[]]>([
    [
      'standard number',
      'number',
      true,
      letters.filter((letter) =>
        [int32(5), double(1.5)].some((value) => !isProblem(formatNumber(value, letter))),
      ),
    ],
    [
      'custom number',
      'number',
      false,
      [
        ...punctuation.filter(
          (mark) => formatNumber(int32(1_234_567), `0${mark}`) !== `1234567${mark}`,
        ),
        'E0',
        'e0',
      ],
    ],
    [
      'standard duration',
      'duration',
      true,
      letters.filter((letter) => !isProblem(formatDuration(durationTicks, letter))),
    ],
    [
      'custom duration',
      'duration',
      false,
      [
        ...letters.filter((letter) => !isProblem(formatDuration(durationTicks, `%${letter}`))),
        "'",
        '"',
        '\\',
        '%',
      ],
    ],
    [
      'standard date',
      'date',
      true,
      letters.filter((letter) => !isProblem(formatDateTime(dateTicks, letter))),
    ],
    [
      'custom date',
      'date',
      false,
      [
        ...letters.filter((letter) => formatDateTime(dateTicks, `%${letter}`) !== letter),
        ':',
        '/',
        "'",
        '"',
        '\\',
        '%',
      ],
    ],
  ])('has one entry for each %s code', (_kind, target, alone, expected) => {
    expect(sorted(codesOf(target, alone))).toEqual(sorted(expected));
  });
});

describe('function reference wording', () => {
  const banned =
    /\b(assumed|guess|probably|use it to|for example|for instance|such as|null|int32|ncalc|binding|evaluator)\b|\be\.g\./i;

  it.each(referenceEntries.map((entry) => [entry.name, entry] as const))(
    '%s holds no banned words',
    (_name, entry) => {
      expect(JSON.stringify(entry)).not.toMatch(banned);
    },
  );
});
