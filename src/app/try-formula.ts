import { createDefaultLeaderboardField } from '../formula/leaderboard-field';
import { createFormulaMemory } from '../formula/formula-memory';
import { normaliseInputName } from '../formula/inputs';
import { computeDashboardFrame } from '../live/compute-frame';
import { computeVariables } from '../live/dashboard-variables';
import { computeFormula } from '../live/live-formula';
import { createLiveState } from '../live/live-state';
import type { DashboardPackage } from '../model/dashboard';
import { findDashboardInputs, type InputUse } from '../model/input-finder';
import { formulaInput, formulaInputs, inputWarnings } from './formula-inputs';
import { localDateTicks, parseDateTime, parseDuration } from './temporal-text';
import { testValuesFor, type TestValue } from './test-values';
import { formatVariableValue } from './variable-display';

function parseValue(type: InputUse['type'], text: string): TestValue | { error: string } {
  if (!text) return { error: 'expected a value' };
  switch (type) {
    case 'duration': {
      const ticks = parseDuration(text);
      return ticks === undefined ? { error: 'expected m:ss.fff' } : { type, ticks };
    }
    case 'date': {
      const ticks = parseDateTime(text);
      return ticks === undefined
        ? { error: 'expected YYYY-MM-DD HH:mm:ss' }
        : { type, now: false, ticks };
    }
    case 'text':
      return { type, value: text };
    case 'boolean':
    case 'unknown':
      if (/^(true|false)$/i.test(text))
        return { type: 'boolean', value: text.toLowerCase() === 'true' };
      if (type === 'boolean') return { error: 'expected true or false' };
  }
  const value = Number(text);
  if (type === 'unknown' && !Number.isFinite(value)) return { type: 'text', value: text };
  if (!Number.isFinite(value)) return { error: 'expected a finite number' };
  if (type === 'integer' && !Number.isInteger(value)) return { error: 'expected a whole number' };
  return { type: 'number', value };
}

type Sample = { values: Record<string, TestValue> } | { error: string };

/** Pair lists by position; a single value applies to every row. Keys are normalised input names. */
export function parseSets(sets: string[]): { error: string } | { rows: Sample[]; names: string[] } {
  const columns = new Map<string, (TestValue | { error: string })[]>();
  let count = 1;
  for (const set of sets) {
    const equals = set.indexOf('=');
    const name = normaliseInputName(set.slice(0, equals).trim());
    if (
      equals < 0 ||
      !name ||
      name.startsWith('variable.') ||
      name.includes('[') ||
      name.includes(']')
    ) {
      return { error: `--set ${set}: expected an input name and value, e.g. Rpms=2000` };
    }
    if (columns.has(name)) return { error: `--set ${name} was given twice` };
    const { type } = formulaInput(name);
    const values = set
      .slice(equals + 1)
      .split(',')
      .map((part) => {
        const value = parseValue(type, part.trim());
        return 'error' in value ? { error: `--set ${name}=${part}: ${value.error}` } : value;
      });
    if (values.length > 1 && count > 1 && values.length !== count) {
      return { error: `--set ${name}: expected one value or ${String(count)} values` };
    }
    count = Math.max(count, values.length);
    columns.set(name, values);
  }
  const rows = Array.from({ length: count }, (_, index) => {
    const row: Record<string, TestValue> = {};
    for (const [name, values] of columns) {
      const value = values[index] ?? values[0];
      if (value === undefined) throw new Error('Empty --set column');
      if ('error' in value) return value;
      row[name] = value;
    }
    return { values: row };
  });
  return { rows, names: [...columns.keys()] };
}

/** Independent first driving frames at 0 ms, sharing one local wall-clock reading. */
export function tryFormula(
  pkg: DashboardPackage,
  expression: string,
  sets: string[],
):
  | { error: string; warnings?: string[] }
  | { data: string[]; text: string; failed: boolean; warnings: string[] } {
  const parsed = parseSets(sets);
  if ('error' in parsed) return parsed;
  const read = findDashboardInputs(pkg).inputs;
  const supplied = parsed.names;
  const warnings = inputWarnings(
    read.map((input) => input.name),
    supplied,
    expression,
  );
  const inputs = [...read, ...formulaInputs(expression), ...supplied.map(formulaInput)];
  const field = createDefaultLeaderboardField();
  const now = localDateTicks(new Date());
  const time = { nowMs: 0, random: Math.random };
  const results = parsed.rows.map((sample) => {
    if ('error' in sample) return sample;
    const testValues = {
      ...testValuesFor(inputs, new Map(Object.entries(sample.values)), now),
      field,
    };
    const state = createLiveState();
    const { shown } = computeDashboardFrame(
      pkg.main,
      pkg.widgets,
      'driving',
      null,
      testValues,
      time,
      state,
    );
    const frame = {
      file: pkg.main,
      testValues,
      time,
      state,
      screenNames: { active: state.rootScreenName, root: state.rootScreenName },
      passed: new Map(),
      repeatIndices: [],
    };
    // With no screen the live loop stops after the screen choice, before ordinary variables.
    if (shown === null) computeVariables(frame, false);
    const problems: string[] = [];
    const result = computeFormula(expression, frame, createFormulaMemory(), (reason) => {
      problems.push(reason);
    });
    if ('reason' in result || problems.length > 0) {
      if ('reason' in result) problems.push(result.reason);
      return { error: problems.join('; ') };
    }
    return { value: formatVariableValue(result.value) };
  });
  const failed = results.some((row) => 'error' in row);
  const data = results.map((row, index) =>
    'value' in row ? row.value : `Row ${String(index + 1)}: ${row.error.replace(/[\r\n]+/g, ' ')}`,
  );
  const text = data.join('\n');
  return failed && data.length === 1 ? { error: text, warnings } : { data, text, failed, warnings };
}
