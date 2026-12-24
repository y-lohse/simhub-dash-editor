// What a formula reads in one frame: docs/format/simhub-item-model.md, "Bindings" and
// "Dashboard variables".
import { toDouble } from '../formula/conversions';
import { evaluateFormula } from '../formula/evaluate-formula';
import type { FormulaMemory } from '../formula/formula-memory';
import type { LeaderboardCar } from '../formula/leaderboard-field';
import { parseFormula } from '../formula/parse-formula';
import type { FormulaValue } from '../formula/values';
import type { DashboardFile, DashboardVariable } from '../model/dashboard';
import { variableIdentity } from '../model/variable-identity';
import type { LiveState } from './live-state';

export interface TestValues {
  /** Input values by normalised name, e.g. `DataCorePlugin.GameData.Rpms`. */
  readonly inputs: ReadonlyMap<string, FormulaValue>;
  /** The field of cars, in leaderboard row order. */
  readonly field: readonly LeaderboardCar[];
  /** Results of hardware and system calls, keyed by `hardwareCallKey`. */
  readonly hardware: ReadonlyMap<string, FormulaValue>;
}

export interface FrameTime {
  /** Milliseconds on any origin that only moves forward. */
  readonly nowMs: number;
  /** Samples in [0, 1), for `rand`. */
  readonly random: () => number;
}

/** What `activescreenname()` and `rootdashboardscreenname()` answer. */
export interface ScreenNames {
  readonly active: string | null;
  readonly root: string | null;
}

/** Everything the formulas of one file read in one step of a frame. */
export interface FormulaFrame {
  readonly file: DashboardFile;
  readonly testValues: TestValues;
  readonly time: FrameTime;
  readonly state: LiveState;
  readonly screenNames: ScreenNames;
  /** This frame's values of the variables the parent's `WidgetItem` passes, by lowercase name. */
  readonly passed: ReadonlyMap<string, FormulaValue>;
  /** The copy numbers of the layers the formula sits in, outermost first, for `repeatindex()`. */
  readonly repeatIndices: readonly number[];
}

export type FormulaResult = { value: FormulaValue } | { reason: string };

const WALL_CLOCK = 'DataCorePlugin.CurrentDateTime';
const VARIABLE = 'variable.';

/**
 * Computes `expression` in `frame` with one binding's or variable's `memory`. Each read of a
 * variable the file does not declare reads null and is passed to `undefinedVariable`.
 */
export function computeFormula(
  expression: string,
  frame: FormulaFrame,
  memory: FormulaMemory,
  undefinedVariable: (reason: string) => void,
): FormulaResult {
  const { file, testValues, time, state, screenNames, passed, repeatIndices } = frame;
  let parsed = state.formulas.get(expression);
  if (parsed === undefined) {
    parsed = parseFormula(expression);
    state.formulas.set(expression, parsed);
  }
  if ('error' in parsed) {
    return { reason: `syntax error at ${String(parsed.error.position)}: ${parsed.error.message}` };
  }
  const { inputs, field, hardware } = testValues;
  const wallClock = inputs.get(WALL_CLOCK);
  const result = evaluateFormula(parsed, {
    lookup: (name) => {
      if (!name.startsWith(VARIABLE)) return inputs.get(name);
      const variable = name.slice(VARIABLE.length);
      const declared = readVariable(file, state, variable);
      const value = declared === undefined ? passed.get(variable) : declared;
      if (value === undefined) {
        undefinedVariable(`${name} is read but never defined in ${file.fileName}`);
      }
      return value;
    },
    time: { nowMs: time.nowMs, random: time.random, memory },
    referenceDate:
      typeof wallClock === 'object' && wallClock?.kind === 'date' ? wallClock.ticks : undefined,
    dashboard: {
      activeScreenName: screenNames.active,
      rootDashboardScreenName: screenNames.root,
      width: file.dashboard.BaseWidth,
      height: file.dashboard.BaseHeight,
      minimumShownRpm: numberInput(inputs, 'DataCorePlugin.GameData.CarSettings_MinimumShownRPM'),
      maxRpm: numberInput(inputs, 'DataCorePlugin.GameData.CarSettings_MaxRPM'),
      storedValues: state.storedValues,
      repeatIndices,
    },
    hardwareValues: hardware,
    field,
  });
  return 'error' in result
    ? { reason: `formula error at ${String(result.error.position)}: ${result.error.reason}` }
    : result;
}

/**
 * The key of the file's variable, which is at `index` of its list, in the live state's
 * `variables`: the same wherever the variable moves.
 */
export function variableKey(
  file: DashboardFile,
  variable: DashboardVariable | undefined,
  index: number,
): string {
  return `${file.fileName}/${variableIdentity(variable, index)}`;
}

/** The current value of the file's first variable named `name` (lowercase); undefined if none. */
function readVariable(
  file: DashboardFile,
  state: LiveState,
  name: string,
): FormulaValue | undefined {
  const variables = file.dashboard.Variables?.DashboardVariables ?? [];
  const index = variables.findIndex(
    (variable) => (variable.VariableName ?? '').toLowerCase() === name,
  );
  if (index < 0) return undefined;
  return state.variables.get(variableKey(file, variables[index], index))?.value ?? null;
}

function numberInput(inputs: TestValues['inputs'], name: string): number | undefined {
  const value = inputs.get(name);
  const number = value === undefined || value === null ? undefined : toDouble(value);
  return number !== undefined && Number.isFinite(number) ? number : undefined;
}
