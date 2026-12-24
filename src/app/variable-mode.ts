import type { DashboardVariable } from '../model/dashboard';
import type { ItemBinding } from './item-bindings';

/** The kind of the variable's formula, as the formula editor names a setting's. */
export function variableMode(variable: DashboardVariable): ItemBinding['mode'] {
  const interpreter = variable.ValueExpression?.Interpreter ?? 0;
  if (interpreter === 0) return 'formula';
  return interpreter === 1 ? 'JavaScript (unsupported)' : 'unknown';
}
