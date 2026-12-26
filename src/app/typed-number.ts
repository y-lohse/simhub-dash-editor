import { evaluateMaths } from './maths';

/** What a number field's text asks for: a value, or an amount to add to each item's own. */
export type TypedNumber = { readonly to: number } | { readonly by: number };

/**
 * For several items a sum that starts with `+` is an amount: `+10` adds, `+-10` takes away. `-10` is
 * a negative number, as for one item. Undefined for what is not a sum.
 */
export function typedNumber(typed: string, several: boolean): TypedNumber | undefined {
  const sum = evaluateMaths(typed);
  if (sum === undefined) return undefined;
  return several && typed.trimStart().startsWith('+') ? { by: sum } : { to: sum };
}
