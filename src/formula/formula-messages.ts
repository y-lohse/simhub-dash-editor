// What the editor says is wrong with a formula. The parser, the evaluator and the checks of the
// formula as written share these, so that one problem has one message everywhere.
import { describeArgumentCounts, functionTable, type ArgumentCounts } from './function-table';
import { driverFieldNames, driverSectorSeriesNames } from './leaderboard-functions';
import { nearestName } from './reference-search';

// The lists are read when asked: the tables they come from use these messages too.
export function unknownFunction(name: string): string {
  const functions = functionTable.flatMap((one) => (one.match === 'exact' ? [one.name] : []));
  const near = nearestName(name, functions);
  const advice = near === undefined ? 'Find it in the Reference tab.' : `Did you mean ${near}?`;
  return `Unknown function: ${name}. ${advice}`;
}

export function unknownDriverField(name: string): string {
  const near = nearestName(name, [
    ...driverFieldNames.map((field) => `driver${field}`),
    ...driverSectorSeriesNames.map((series) => `driversector${series}`),
  ]);
  const advice =
    near === undefined
      ? 'Find the driver functions in the Reference tab.'
      : `Did you mean ${near}?`;
  return `Unknown driver field: ${name}. ${advice}`;
}

export function wrongArgumentCount(name: string, counts: ArgumentCounts, count: number): string {
  const expected = describeArgumentCounts(counts);
  let least: number;
  let most: number;
  if (typeof counts === 'number') least = most = counts;
  else if ('minimum' in counts) [least, most] = [counts.minimum, Infinity];
  else [least, most] = [Math.min(...counts), Math.max(...counts)];
  let advice = 'Add or remove one.';
  if (count < least) advice = `Add ${String(least - count)}.`;
  else if (count > most) advice = `Remove ${String(count - most)}.`;
  const noun = expected === '1' ? 'argument' : 'arguments';
  return `${name} takes ${expected} ${noun}, not ${String(count)}. ${advice}`;
}

/** `read` is what the formula reads, as `variable.Name`; `near` a variable it may stand for. */
export function undefinedVariable(read: string, file: string | null, near?: string): string {
  const where = file === null ? '' : ` in ${file}`;
  const advice =
    near === undefined
      ? 'Add it to the dashboard variables, or check the name.'
      : `Did you mean [variable.${near}]?`;
  return `${read} is read but never defined${where}. ${advice}`;
}
