import { describe, expect, it } from 'vitest';
import { evaluateFormula, type FormulaContext, type FormulaValue } from './evaluate-formula';
import { createFormulaMemory } from './formula-memory';
import { referenceEntries, type ReferenceExample } from './function-reference';
import { acceptsArgumentCount, findFormulaFunction } from './function-table';
import { normaliseInputName } from './inputs';
import { createDefaultLeaderboardField } from './leaderboard-field';
import { driverFieldNames, driverSectorSeriesNames } from './leaderboard-functions';
import { parseFormula } from './parse-formula';
import { testFormulaContext } from './test-fixtures/formula-context';
import { defaultValueText } from './format-value';

/** Runs the formula at each moment of its situation, with one memory, and returns the last result. */
function run({ formula, situation }: ReferenceExample): FormulaValue {
  const parsed = parseFormula(formula);
  if ('error' in parsed) throw new Error(parsed.error.message);
  const field = createDefaultLeaderboardField().map((car, row) => ({
    ...car,
    ...situation?.cars?.[row],
  }));
  const memory = createFormulaMemory();
  const moments = [...(situation?.earlier ?? []), { msAgo: 0, inputs: situation?.inputs ?? {} }];
  const now = 10_000;
  let value: FormulaValue = null;
  for (const { msAgo, inputs } of moments) {
    const values = new Map(
      Object.entries(inputs).map(([name, input]) => [normaliseInputName(name), input]),
    );
    const context: FormulaContext = testFormulaContext({
      lookup: (name) => values.get(name),
      time: { nowMs: now - msAgo, memory, random: () => 0 },
      field,
    });
    const result = evaluateFormula(parsed, context);
    if ('error' in result) throw new Error(result.error.reason);
    value = result.value;
  }
  return value;
}

describe('function reference examples', () => {
  it.each(
    referenceEntries.flatMap((entry) =>
      entry.examples.map((example) => [entry.name, example.formula, example] as const),
    ),
  )('%s: %s', (_name, _formula, example) => {
    expect(defaultValueText(run(example))).toBe(example.result);
  });
});

describe('function reference arguments', () => {
  it.each(
    referenceEntries
      .filter((entry) => entry.form === 'call')
      .map((entry) => [entry.name, entry] as const),
  )('%s takes the counts of the function table', (name, entry) => {
    const found = findFormulaFunction(name);
    if (!found) throw new Error(`No function ${name}`);
    if (found.match === 'prefix') {
      const fields = found.name === 'driver' ? driverFieldNames : driverSectorSeriesNames;
      expect(fields).toContain(name.slice(found.name.length));
    }
    const required = entry.arguments.filter((argument) => !argument.optional).length;
    const repeats = entry.arguments.some((argument) => argument.repeats);
    expect(entry.arguments.slice(0, required).every((argument) => !argument.optional)).toBe(true);
    for (let count = 0; count <= 12; count++) {
      expect([count, acceptsArgumentCount(found.counts, count)]).toEqual([
        count,
        count >= required && (repeats || count <= entry.arguments.length),
      ]);
    }
  });
});
