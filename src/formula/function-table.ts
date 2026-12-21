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
import { dashboardInfo, repeatIndex, rpmTickValue } from './dashboard-functions';
import { hardwareAction, hardwareTestValue } from './hardware-functions';
import { getValue, property, setValue } from './indirect-functions';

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
import type { FormulaContext } from './formula-context';
import {
  aheadBehind,
  bestLapPosition,
  bestSplit,
  carClassCount,
  carClassInfo,
  driverField,
  driverGameSpecificData,
  driverSector,
  isPlayer,
  playerClassPosition,
  playerPosition,
  sessionSector,
} from './leaderboard-functions';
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
  argumentSource: (index: number) => string;
  context: FormulaContext;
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
    ['bestsectortime', 2, sessionSector('best')],
    ['currentlapgetsectortime', 2, sessionSector('currentLap')],
    ['drivergamespecificdata', 2, driverGameSpecificData],
    ['getbestlapopponentleaderboardposition', 1, bestLapPosition(false)],
    ['getbestlapopponentleaderboardposition_playerclassonly', 1, bestLapPosition(true)],
    ['getbestsplitleaderboardposition', 1, bestSplit(false, 'position')],
    ['getbestsplitleaderboardposition_playerclassonly', 1, bestSplit(true, 'position')],
    ['getbestsplittime', 1, bestSplit(false, 'time')],
    ['getbestsplittime_playerclassonly', 1, bestSplit(true, 'time')],
    ['getleaderboardcarclasscolor', 1, carClassInfo('classColor')],
    ['getleaderboardcarclasscount', 0, carClassCount],
    ['getleaderboardcarclassname', 1, carClassInfo('className')],
    ['getleaderboardcarclassopponentscount', 1, carClassInfo('count')],
    ['getleaderboardcarclasstextcolor', 1, carClassInfo('classTextColor')],
    ['getopponentleaderboardposition_aheadbehind', 1, aheadBehind(false)],
    ['getopponentleaderboardposition_aheadbehind_playerclassonly', 1, aheadBehind(true)],
    ['getopponentleaderboardposition_playerclassonly', 1, playerClassPosition],
    ['getplayerleaderboardposition', 0, playerPosition],
    ['isplayer', 1, isPlayer],
    ['lastlapgetsectortime', 2, sessionSector('lastLap')],
    ['sessionbestlapgetsectortime', 2, sessionSector('bestLap')],
  ]),
  {
    name: 'driversector',
    match: 'prefix',
    counts: 3,
    family: 'leaderboard',
    implementation: driverSector,
  },
  {
    name: 'driver',
    match: 'prefix',
    counts: 1,
    family: 'leaderboard',
    implementation: driverField,
  },
  ...entries('dashboard info', [
    ['activescreenname', 0, dashboardInfo('activeScreenName')],
    ['dashboarddirectory', 0, dashboardInfo('directory')],
    ['dashboardheight', 0, dashboardInfo('height')],
    ['dashboardwidth', 0, dashboardInfo('width')],
    ['getrpmtickvalue', 1, rpmTickValue],
    ['repeatindex', [0, 1], repeatIndex],
    ['rootdashboardscreenname', 0, dashboardInfo('rootDashboardScreenName')],
  ]),
  ...entries('indirect', [
    ['getvalue', { minimum: 2 }, getValue],
    ['prop', 1, property],
    ['setvalue', 2, setValue],
  ]),
  ...entries('hardware/system', [
    ['downloadstring', 2, hardwareTestValue],
    ['downloadstringasync', 2, hardwareTestValue],
    ['getcontrolleraxis', 2, hardwareTestValue],
    ['getcontrollerbuttonstate', 2, hardwareTestValue],
    ['getcontrollername', 1, hardwareTestValue],
    ['getcontrollerpid', 1, hardwareTestValue],
    ['getdeviceaccessorycolor', 1, hardwareTestValue],
    ['getdevicebuttoncolor', 1, hardwareTestValue],
    ['getdevicehardwareledcolor', 1, hardwareTestValue],
    ['getdeviceinstanceid', 0, hardwareTestValue],
    ['getdevicetelemetryledcolor', 1, hardwareTestValue],
    ['getdevicetypeid', 0, hardwareTestValue],
    ['getdevicetypename', 0, hardwareTestValue],
    ['gethidmessage', 2, hardwareTestValue],
    ['gethidmessagebyte', 3, hardwareTestValue],
    ['isbuttonpressed', 0, hardwareTestValue],
    ['readtextfile', 1, hardwareTestValue],
    ['timesincelastevent', 1, hardwareTestValue],
    ['triggeraction', 1, hardwareAction],
    ['writehid', 2, hardwareAction],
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
