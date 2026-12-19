export interface DecimalValue {
  readonly kind: 'decimal';
  readonly coefficient: bigint;
  readonly scale: number;
}

export type NumericValue =
  | { readonly kind: 'int32' | 'double' | 'single'; readonly value: number }
  | { readonly kind: 'int64'; readonly value: bigint }
  | DecimalValue;

export type FormulaValue =
  | NumericValue
  | { readonly kind: 'timespan' | 'date'; readonly ticks: bigint }
  | string
  | boolean
  | null;

export interface ValueProblem {
  reason: string;
}

export type ComputedValue = FormulaValue | ValueProblem;

export function problem(reason: string): ValueProblem {
  return { reason };
}

export const int32 = (value: number): NumericValue => ({ kind: 'int32', value: value | 0 });
export const int64 = (value: bigint): NumericValue => ({
  kind: 'int64',
  value: BigInt.asIntN(64, value),
});
export const double = (value: number): NumericValue => ({ kind: 'double', value });
export const single = (value: number): NumericValue => ({
  kind: 'single',
  value: Math.fround(value),
});

export function isNumeric(value: FormulaValue): value is NumericValue {
  return (
    value !== null && typeof value === 'object' && ('value' in value || value.kind === 'decimal')
  );
}

export function isProblem(value: ComputedValue): value is ValueProblem {
  return value !== null && typeof value === 'object' && 'reason' in value;
}

export function integerLiteral(text: string): ComputedValue {
  const digits = text.replace(/^0+(?=\d)/, '');
  if (digits.length > 19) return problem('Integer literal is outside Int64 range');
  const magnitude = BigInt(digits);
  if (magnitude <= 2147483647n) return int32(Number(magnitude));
  if (magnitude <= 9223372036854775807n) return int64(magnitude);
  return problem('Integer literal is outside Int64 range');
}
