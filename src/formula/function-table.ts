import {
  absolute,
  binaryDouble,
  conditional,
  extreme,
  ieeeRemainder,
  logarithm,
  membership,
  rounding,
  sign,
  unaryDouble,
} from './built-in-maths';
import { colorRampFunction } from './color-functions';

import {
  compareVersions,
  format,
  isNull,
  lowerCase,
  padLeft,
  progress,
  replace,
  secondsToTimespan,
  substring,
  timespanToSeconds,
  title,
  toShortTime,
  upperCase,
} from './display-functions';
import type { FormulaInputs } from './inputs';
import { blink, loopingTimer, rand, scroll, watchChange } from './memory-functions';
import type { FormulaNode } from './syntax';
import type { ComputedValue, FormulaValue } from './values';

export type FunctionFamily =
  | 'maths'
  | 'text/time'
  | 'colour'
  | 'memory over time'
  | 'leaderboard'
  | 'dashboard info'
  | 'indirect'
  | 'hardware/system';
export type ArgumentCounts = number | readonly number[] | { readonly minimum: number };
export type FormulaSteps<T> = Generator<FormulaNode, T, FormulaValue>;

interface FunctionCall {
  name: string;
  args: readonly FormulaNode[];
  arg: (index: number) => FormulaSteps<FormulaValue>;
  inputs: FormulaInputs;
}

export type FormulaFunction = (call: FunctionCall) => FormulaSteps<ComputedValue>;

export interface FunctionEntry {
  readonly name: string;
  readonly match: 'exact' | 'prefix';
  readonly family: FunctionFamily;
  readonly counts: ArgumentCounts;
  readonly implementation?: FormulaFunction;
}

function entries(
  family: FunctionFamily,
  definitions: readonly (readonly [string, ArgumentCounts, FormulaFunction?])[],
): FunctionEntry[] {
  return definitions.map(([name, counts, implementation]) => ({
    name,
    match: 'exact',
    family,
    counts,
    implementation,
  }));
}

export const functionTable: readonly FunctionEntry[] = [
  ...entries('maths', [
    ['abs', 1, absolute],
    ['acos', 1, unaryDouble(Math.acos)],
    ['asin', 1, unaryDouble(Math.asin)],
    ['atan', 1, unaryDouble(Math.atan)],
    ['ceiling', 1, unaryDouble(Math.ceil)],
    ['cos', 1, unaryDouble(Math.cos)],
    ['exp', 1, unaryDouble(Math.exp)],
    ['floor', 1, unaryDouble(Math.floor)],
    ['ieeeremainder', 2, binaryDouble(ieeeRemainder)],
    ['if', 3, conditional],
    ['in', { minimum: 2 }, membership],
    ['log', 2, binaryDouble(logarithm)],
    ['log10', 1, unaryDouble(Math.log10)],
    ['max', 2, extreme(true)],
    ['min', 2, extreme(false)],
    ['pow', 2, binaryDouble(Math.pow)],
    ['round', 2, rounding],
    ['sign', 1, sign],
    ['sin', 1, unaryDouble(Math.sin)],
    ['sqrt', 1, unaryDouble(Math.sqrt)],
    ['tan', 1, unaryDouble(Math.tan)],
    ['truncate', 1, unaryDouble(Math.trunc)],
    ['maximum', 2],
    ['minimum', 2],
  ]),
  ...entries('text/time', [
    ['compareversions', 2, compareVersions],
    ['format', [2, 3], format],
    ['isnull', [1, 2], isNull],
    ['lcase', 1, lowerCase],
    ['left', 3, substring(false)],
    ['padleft', 2, padLeft],
    ['progress', [3, 4], progress],
    ['replace', 3, replace],
    ['right', 3, substring(true)],
    ['secondstotimespan', 1, secondsToTimespan],
    ['tcase', 1, title],
    ['timespantoseconds', 1, timespanToSeconds],
    ['toshorttime', [2, 3, 4], toShortTime],
    ['ucase', 1, upperCase],
  ]),
  ...entries('colour', [
    ['createthreecolorsgradient', 7, colorRampFunction],
    ['createtwocolorsgradient', 5, colorRampFunction],
    ['mapthreecolors', 7, colorRampFunction],
    ['maptwocolors', 5, colorRampFunction],
  ]),
  ...entries('memory over time', [
    ['blink', 3, blink],
    ['changed', [2, 3], watchChange('changed')],
    ['isdecreasing', [2, 3], watchChange('<')],
    ['isincreasing', [2, 3], watchChange('>')],
    ['loopingtimer', 1, loopingTimer],
    ['rand', 1, rand],
    ['scroll', [3, 4], scroll],
  ]),
  ...entries('leaderboard', [
    ['bestsectortime', 2],
    ['currentlapgetsectortime', 2],
    ['drivergamespecificdata', 2],
    ['getbestlapopponentleaderboardposition', 1],
    ['getbestlapopponentleaderboardposition_playerclassonly', 1],
    ['getbestsplitleaderboardposition', 1],
    ['getbestsplitleaderboardposition_playerclassonly', 1],
    ['getbestsplittime', 1],
    ['getbestsplittime_playerclassonly', 1],
    ['getleaderboardcarclasscolor', 1],
    ['getleaderboardcarclasscount', 0],
    ['getleaderboardcarclassname', 1],
    ['getleaderboardcarclassopponentscount', 1],
    ['getleaderboardcarclasstextcolor', 1],
    ['getopponentleaderboardposition_aheadbehind', 1],
    ['getopponentleaderboardposition_aheadbehind_playerclassonly', 1],
    ['getopponentleaderboardposition_playerclassonly', 1],
    ['getplayerleaderboardposition', 0],
    ['isplayer', 1],
    ['lastlapgetsectortime', 2],
    ['sessionbestlapgetsectortime', 2],
  ]),
  { name: 'driversector', match: 'prefix', counts: 3, family: 'leaderboard' },
  { name: 'driver', match: 'prefix', counts: 1, family: 'leaderboard' },
  ...entries('dashboard info', [
    ['activescreenname', 0],
    ['dashboarddirectory', 0],
    ['dashboardheight', 0],
    ['dashboardwidth', 0],
    ['getrpmtickvalue', 1],
    ['repeatindex', [0, 1]],
    ['rootdashboardscreenname', 0],
  ]),
  ...entries('indirect', [
    ['getvalue', { minimum: 2 }],
    ['prop', 1],
    ['setvalue', 2],
  ]),
  ...entries('hardware/system', [
    ['downloadstring', 2],
    ['downloadstringasync', 2],
    ['getcontrolleraxis', 2],
    ['getcontrollerbuttonstate', 2],
    ['getcontrollername', 1],
    ['getcontrollerpid', 1],
    ['getdeviceaccessorycolor', 1],
    ['getdevicebuttoncolor', 1],
    ['getdevicehardwareledcolor', 1],
    ['getdeviceinstanceid', 0],
    ['getdevicetelemetryledcolor', 1],
    ['getdevicetypeid', 0],
    ['getdevicetypename', 0],
    ['gethidmessage', 2],
    ['gethidmessagebyte', 3],
    ['isbuttonpressed', 0],
    ['readtextfile', 1],
    ['timesincelastevent', 1],
    ['triggeraction', 1],
    ['writehid', 2],
  ]),
];

const exactNames = new Map(
  functionTable.filter((entry) => entry.match === 'exact').map((entry) => [entry.name, entry]),
);
const prefixes = functionTable
  .filter((entry) => entry.match === 'prefix')
  .sort((a, b) => b.name.length - a.name.length);

export function findFormulaFunction(name: string): FunctionEntry | undefined {
  const key = name.toLowerCase();
  return exactNames.get(key) ?? prefixes.find((entry) => key.startsWith(entry.name));
}

export function acceptsArgumentCount(counts: ArgumentCounts, count: number): boolean {
  if (typeof counts === 'number') return count === counts;
  return 'minimum' in counts ? count >= counts.minimum : counts.includes(count);
}

export function describeArgumentCounts(counts: ArgumentCounts): string {
  if (typeof counts === 'number') return String(counts);
  return 'minimum' in counts ? `at least ${String(counts.minimum)}` : counts.join(' or ');
}
