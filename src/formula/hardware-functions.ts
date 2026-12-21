import type { FormulaFunction, FormulaSteps } from './function-table';
import { problem, type FormulaValue } from './values';

function argumentKey(value: FormulaValue): string {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  switch (value.kind) {
    case 'int32':
      return String(value.value);
    case 'decimal':
      return `decimal:${String(value.coefficient)}:${String(value.scale)}`;
    case 'date':
    case 'timespan':
      return `${value.kind}:${String(value.ticks)}`;
    default:
      return `${value.kind}:${Object.is(value.value, -0) ? '-0' : String(value.value)}`;
  }
}

export function hardwareCallKey(name: string, values: readonly FormulaValue[]): string {
  return `${name.toLowerCase()}(${values.map(argumentKey).join(', ')})`;
}

function* callArguments({
  args,
  arg,
}: Parameters<FormulaFunction>[0]): FormulaSteps<FormulaValue[]> {
  const values: FormulaValue[] = [];
  for (let i = 0; i < args.length; i++) values.push(yield* arg(i));
  return values;
}

export const hardwareTestValue: FormulaFunction = function* (call) {
  const key = hardwareCallKey(call.name, yield* callArguments(call));
  const value = call.context.hardwareValues.get(key);
  return value === undefined ? problem(`no test value for ${key}`) : value;
};

export const hardwareAction: FormulaFunction = function* (call) {
  yield* callArguments(call);
  return null;
};
