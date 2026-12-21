import { maxDateTicks } from './dates';
import { fitDecimal } from './decimal';
import type { FormulaContext } from './formula-context';
import { problem, single, type ComputedValue } from './values';

export function normaliseInputName(name: string): string {
  if (!name || name.includes('.')) return /^variable\./i.test(name) ? name.toLowerCase() : name;
  return `DataCorePlugin.GameData.${name}`;
}

export function readFormulaInput(context: FormulaContext, name: string): ComputedValue {
  const value = context.lookup(normaliseInputName(name)) ?? null;
  if (value === null || typeof value !== 'object') return value;
  switch (value.kind) {
    case 'int32':
      if ((value.value | 0) === value.value) return value;
      break;
    case 'int64':
      if (BigInt.asIntN(64, value.value) === value.value) return value;
      break;
    case 'timespan':
      if (BigInt.asIntN(64, value.ticks) === value.ticks) return value;
      break;
    case 'date':
      if (value.ticks >= 0n && value.ticks <= maxDateTicks) return value;
      break;
    case 'decimal':
      if (
        Number.isInteger(value.scale) &&
        value.scale >= 0 &&
        value.scale <= 28 &&
        fitDecimal(value.coefficient, 0)
      )
        return value;
      break;
    case 'single':
      return single(value.value);
    case 'double':
      return value;
  }
  return problem(`Input ${name} is outside the range of ${value.kind}`);
}
