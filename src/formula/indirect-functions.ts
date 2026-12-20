import { conversionText } from './conversions';
import type { FormulaFunction } from './function-table';
import { readFormulaInput } from './inputs';
import { problem } from './values';

export const property: FormulaFunction = function* ({ arg, inputs }) {
  return readFormulaInput(inputs, conversionText(yield* arg(0)));
};

export const getValue: FormulaFunction = function* ({ arg, inputs }) {
  const storedValues = inputs.dashboard?.storedValues;
  if (!storedValues) return problem('getvalue requires dashboard.storedValues');
  const key = conversionText(yield* arg(0));
  const value = storedValues.get(key);
  return value === undefined ? yield* arg(1) : value;
};

export const setValue: FormulaFunction = function* ({ arg, inputs }) {
  const storedValues = inputs.dashboard?.storedValues;
  if (!storedValues) return problem('setvalue requires dashboard.storedValues');
  const key = conversionText(yield* arg(0));
  const value = yield* arg(1);
  storedValues.set(key, value);
  return value;
};
