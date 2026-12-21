import type { DashboardFormulaContext } from './dashboard-functions';
import type { FormulaTime } from './formula-memory';
import type { LeaderboardCar } from './leaderboard-field';
import type { FormulaValue } from './values';

/** Everything a formula can read besides its own text; see docs/format/formulas.md ("Context"). */
export interface FormulaContext {
  /** Input values by normalised name (`normaliseInputName`); undefined when the input is missing. */
  readonly lookup: (name: string) => FormulaValue | undefined;
  /** The clock and the evaluating binding's own memory. */
  readonly time: FormulaTime;
  /** Today, in DateTime ticks, for date literals without a date; absent without a wall clock. */
  readonly referenceDate?: bigint;
  readonly dashboard: DashboardFormulaContext;
  /** Results of hardware and system calls, keyed by `hardwareCallKey`. */
  readonly hardwareValues: ReadonlyMap<string, FormulaValue>;
  /** The field of cars, in leaderboard row order. */
  readonly field: readonly LeaderboardCar[];
}
