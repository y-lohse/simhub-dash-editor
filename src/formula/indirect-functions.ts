import { conversionText } from './conversions';
import type { FormulaFunction } from './function-table';
import { readFormulaInput } from './inputs';

export const property: FormulaFunction = function* ({ arg, context }) {
  return readFormulaInput(context, conversionText(yield* arg(0)));
};

export const getValue: FormulaFunction = function* ({ arg, context }) {
  const { storedValues } = context.dashboard;
  const key = conversionText(yield* arg(0));
  const value = storedValues.get(key);
  return value === undefined ? yield* arg(1) : value;
};

export const setValue: FormulaFunction = function* ({ arg, context }) {
  const { storedValues } = context.dashboard;
  const key = conversionText(yield* arg(0));
  const value = yield* arg(1);
  storedValues.set(key, value);
  return value;
};
