import type { DashboardVariable, Formula } from '../model/dashboard';
import type { ItemBinding } from './item-bindings';

/** The kind of a formula outside a binding, as the formula editor names a setting's. */
export function formulaMode(formula: Formula | undefined): ItemBinding['mode'] {
  const interpreter = formula?.Interpreter ?? 0;
  if (interpreter === 0) return 'formula';
  return interpreter === 1 ? 'JavaScript (unsupported)' : 'unknown';
}

export function variableMode(variable: DashboardVariable): ItemBinding['mode'] {
  return formulaMode(variable.ValueExpression);
}
