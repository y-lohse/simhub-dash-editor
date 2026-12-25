// What a formula reads in one frame: docs/format/simhub-item-model.md, "Bindings" and
// "Dashboard variables".
import { partOf } from '../formula/check-formula';
import { toDouble } from '../formula/conversions';
import { evaluateFormula } from '../formula/evaluate-formula';
import type { FormulaContext } from '../formula/formula-context';
import type { FormulaMemory } from '../formula/formula-memory';
import type { LeaderboardCar } from '../formula/leaderboard-field';
import { undefinedVariable as undefinedVariableMessage } from '../formula/formula-messages';
import { parseFormula } from '../formula/parse-formula';
import type { FormulaNode } from '../formula/syntax';
import type { FormulaValue } from '../formula/values';
import type { DashboardFile, DashboardVariable } from '../model/dashboard';
import { variableIdentity } from '../model/variable-identity';
import { ownKey } from './item-inspection';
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

/** `message` is `reason` without its kind; `from` and `to` are where in the expression it is. */
export interface FormulaFailure {
  readonly reason: string;
  readonly message: string;
  readonly from: number;
  readonly to: number;
}

const WALL_CLOCK = 'DataCorePlugin.CurrentDateTime';
const VARIABLE = 'variable.';

/** A failing formula fails on every frame; its parsed nodes are kept from one to the next. */
const parts = new WeakMap<FormulaNode, { from: number; to: number }>();

/**
 * Computes `expression` in `frame` with one binding's or variable's `memory`. Each read of a
 * variable the file does not declare reads null and is passed to `undefinedVariable`.
 */
export function computeFormula(
  expression: string,
  frame: FormulaFrame,
  memory: FormulaMemory,
  undefinedVariable: (reason: string) => void,
  /** Told where a formula that fails does so. */
  failed?: (failure: FormulaFailure) => void,
): FormulaResult {
  const { file, testValues, time, state, screenNames, passed, repeatIndices } = frame;
  let parsed = state.formulas.get(expression);
  if (parsed === undefined) {
    parsed = parseFormula(expression);
    state.formulas.set(expression, parsed);
  }
  const failure = (kind: string, message: string, part: { from: number; to: number }) => {
    const reason = `${kind}: ${message}`;
    failed?.({ reason, message, ...part });
    return { reason };
  };
  if ('error' in parsed) {
    const { message, position } = parsed.error;
    return failure('syntax error', message, { from: position, to: position });
  }
  const { inputs, field, hardware } = testValues;
  const wallClock = inputs.get(WALL_CLOCK);
  // The whole formula, should the evaluator not say.
  let part = { from: 0, to: expression.length };
  const context: FormulaContext = {
    lookup: (name) => {
      if (!name.startsWith(VARIABLE)) return inputs.get(name);
      const variable = name.slice(VARIABLE.length);
      const declared = readVariable(file, state, variable);
      const value = declared === undefined ? passed.get(variable) : declared;
      if (value === undefined) {
        undefinedVariable(undefinedVariableMessage(name, file.fileName));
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
  };
  const result = evaluateFormula(parsed, context, (node) => {
    let found = parts.get(node);
    if (!found) parts.set(node, (found = partOf(expression, node)));
    part = found;
  });
  return 'error' in result ? failure('formula error', result.error.reason, part) : result;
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
  return ownKey(file.fileName, variableIdentity(variable, index));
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
