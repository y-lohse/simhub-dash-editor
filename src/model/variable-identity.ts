// Which variable is which through every edit: docs/decisions/0007-editing-the-open-dashboard.md.
import { RENAMED_FROM, VARIABLE_IDENTITY, type DashboardVariable, type Formula } from './dashboard';

let lastIdentity = 0;

/** A copy of the variable that is another variable. */
export function asNewVariable(variable: DashboardVariable): DashboardVariable {
  return { ...variable, [VARIABLE_IDENTITY]: ++lastIdentity };
}

/** The variable at `index`, as text; one that did not come from import goes by its place. */
export function variableIdentity(variable: DashboardVariable | undefined, index: number): string {
  const identity = variable?.[VARIABLE_IDENTITY];
  return identity === undefined ? String(index) : `#${String(identity)}`;
}

/** Where the variable with that identity is; -1 when it is not among `variables`. */
export function indexOfVariable(variables: readonly DashboardVariable[], identity: string): number {
  return variables.findIndex((variable, index) => variableIdentity(variable, index) === identity);
}

/**
 * The formula as the user last wrote it: one that only a rename rewrote stands for the one it was,
 * so that it is not taken for a changed one.
 */
export function beforeRenames(formula: Formula | undefined): Formula | undefined {
  const renamed = formula?.[RENAMED_FROM];
  return renamed !== undefined && renamed.expression === formula?.Expression
    ? renamed.formula
    : formula;
}
