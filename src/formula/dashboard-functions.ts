import { toDouble, toInteger } from './conversions';
import type { FormulaFunction } from './function-table';
import { double, int32, problem, type FormulaValue } from './values';

export interface DashboardFormulaContext {
  activeScreenName?: string | null;
  rootDashboardScreenName?: string | null;
  width?: number;
  height?: number;
  directory?: string;
  repeatIndices?: readonly number[];
  minimumShownRpm?: number;
  maxRpm?: number;
  storedValues?: Map<string, FormulaValue>;
}

type DashboardInfoField =
  'activeScreenName' | 'rootDashboardScreenName' | 'width' | 'height' | 'directory';

export function dashboardInfo(field: DashboardInfoField): FormulaFunction {
  // eslint-disable-next-line require-yield -- Dispatch uses generators even for zero-argument calls.
  return function* ({ name, inputs }) {
    const value = inputs.dashboard?.[field];
    if (value === undefined) return problem(`${name} requires dashboard.${field}`);
    return typeof value === 'number' ? double(value) : value;
  };
}

export const repeatIndex: FormulaFunction = function* ({ args, arg, inputs }) {
  const indices = inputs.dashboard?.repeatIndices;
  if (!indices) return problem('repeatindex requires dashboard.repeatIndices');
  const depth = args.length === 0 ? 0n : toInteger(yield* arg(0), 0n, 2147483647n);
  if (depth === undefined) return problem('repeatindex depth must convert to a non-negative Int32');
  const index = indices[indices.length - 1 - Number(depth)];
  return index === undefined
    ? problem(`repeatindex: no repeated layer at depth ${String(depth)}`)
    : int32(index);
};

export const rpmTickValue: FormulaFunction = function* ({ arg, inputs }) {
  const min = inputs.dashboard?.minimumShownRpm;
  if (min === undefined) return problem('getrpmtickvalue requires dashboard.minimumShownRpm');
  const max = inputs.dashboard?.maxRpm;
  if (max === undefined) return problem('getrpmtickvalue requires dashboard.maxRpm');
  const percent = toDouble(yield* arg(0));
  if (percent === undefined || !Number.isFinite(percent))
    return problem('getrpmtickvalue percentage must convert to a finite Double');
  return double(min + (max - min) * (percent / 100));
};
