import type { DashboardPackage } from './dashboard';
import { findDashboardInputs, type FormulaProblemKind } from './input-finder';

/** What is wrong with a formula as written, whatever the values it reads. */
export const FORMULA_ERRORS: ReadonlySet<FormulaProblemKind> = new Set([
  'syntax error',
  'unknown function',
  'wrong argument count',
  'unknown driver field',
]);

/** The number of formulas with errors in the package, widget files included. */
export function countFormulaErrors(dashboardPackage: DashboardPackage): number {
  const { problems } = findDashboardInputs(dashboardPackage);
  return new Set(
    problems.filter(({ kind }) => FORMULA_ERRORS.has(kind)).map(({ location }) => location),
  ).size;
}
