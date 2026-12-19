import { describe, expect, it } from 'vitest';
import { acceptsArgumentCount, findFormulaFunction, functionTable } from './function-table';

const definitions = [
  ['ROUND', 'maths', [2], false, true],
  ['In', 'maths', [2, 3, 4, 5, 6, 7, 8], false, true],
  ['maximum', 'maths', [2], false, false],
  ['format', 'text/time', [2, 3, 4, 5, 6, 7, 8], false, false],
  ['left', 'text/time', [3], false, false],
  ['right', 'text/time', [3], false, false],
  ['mapThreeColors', 'colour', [7], false, false],
  ['changed', 'memory over time', [2, 3], false, false],
  ['DriverName', 'leaderboard', [1], true, false],
  ['DRIVERSECTORTIME', 'leaderboard', [3], true, false],
  ['DRIVERGAMESPECIFICDATA', 'leaderboard', [2], false, false],
  ['getBestLapOpponentLeaderboardPosition', 'leaderboard', [1], false, false],
  ['getBestLapOpponentLeaderboardPosition_PlayerClassOnly', 'leaderboard', [1], false, false],
  ['repeatindex', 'dashboard info', [0, 1], false, false],
  ['prop', 'indirect', [1], false, false],
  ['GetControllerAxis', 'hardware/system', [2], false, false],
] as const;

describe('formula function metadata', () => {
  it.each(definitions)('%s', (name, family, accepted, prefix, implemented) => {
    const entry = findFormulaFunction(name);
    expect(entry).toMatchObject({ family, match: prefix ? 'prefix' : 'exact' });
    if (!entry) throw new Error(`Missing ${name}`);
    expect(Boolean(entry.implementation)).toBe(implemented);
    expect(
      Array.from({ length: 9 }, (_, i) => i).filter((n) => acceptsArgumentCount(entry.counts, n)),
    ).toEqual(accepted);
  });

  it('exposes every name and both prefixes without duplicate dispatch keys', () => {
    expect(new Set(functionTable.map((entry) => entry.name)).size).toBe(102);
    expect(functionTable).toHaveLength(102);
    expect(functionTable.filter((entry) => entry.implementation)).toHaveLength(22);
    expect(findFormulaFunction('unknown')).toBeUndefined();
    expect(findFormulaFunction('xdriverName')).toBeUndefined();
  });
});
