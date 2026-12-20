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
import type { FormulaInputs } from './inputs';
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
    ['compareversions', 2],
    ['format', { minimum: 2 }],
    ['isnull', [1, 2]],
    ['lcase', 1],
    ['left', 3],
    ['padleft', 2],
    ['progress', [3, 4]],
    ['replace', 3],
    ['right', 3],
    ['secondstotimespan', 1],
    ['tcase', 1],
    ['timespantoseconds', 1],
    ['toshorttime', { minimum: 2 }],
    ['ucase', 1],
  ]),
  ...entries('colour', [
    ['createthreecolorsgradient', 7],
    ['createtwocolorsgradient', 5],
    ['mapthreecolors', 7],
    ['maptwocolors', 5],
  ]),
  ...entries('memory over time', [
    ['blink', 3],
    ['changed', [2, 3]],
    ['isdecreasing', [2, 3]],
    ['isincreasing', [2, 3]],
    ['loopingtimer', 1],
    ['rand', 1],
    ['scroll', [3, 4]],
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
