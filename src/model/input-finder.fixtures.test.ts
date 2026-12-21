import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { revisionEndurance } from '../../scripts/fixture/fixture-dashboards';
import { readDashboardFolder } from './dashboard-files';
import { findDashboardInputs } from './input-finder';
import { parseDashboardFiles } from './parse-package';

function revisionEnduranceInputs() {
  const folder = revisionEndurance.find((dashboard) => dashboard.kind === 'folder');
  if (!folder) throw new Error('Revision Endurance folder fixture is not listed');
  const read = readDashboardFolder(
    readdirSync(folder.path, { recursive: true, encoding: 'utf8' })
      .map((path) => join(folder.path, path))
      .filter((path) => statSync(path).isFile())
      .map((path) => ({
        path: `Revision Endurance/${relative(folder.path, path).split(sep).join('/')}`,
        bytes: new Uint8Array(readFileSync(path)),
      })),
  );
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return findDashboardInputs(parsed.dashboardPackage);
}

// Counted by hand from the expressions of the five .djson files.
describe('findDashboardInputs on Revision Endurance', () => {
  const result = revisionEnduranceInputs();
  const game = (name: string) => `DataCorePlugin.GameData.${name}`;

  it('lists the 47 inputs its formulas read', () => {
    expect(result.inputs.map((input) => input.name)).toEqual([
      'DataCorePlugin.Computed.Fuel_LitersPerLap',
      'DataCorePlugin.Computed.Fuel_RemainingLaps',
      'DataCorePlugin.CurrentDateTime',
      ...[
        'ABSActive',
        'ABSLevel',
        'BrakeBias',
        'BrakeTemperatureFrontLeft',
        'BrakeTemperatureFrontRight',
        'BrakeTemperatureRearLeft',
        'BrakeTemperatureRearRight',
        'CarDamage1',
        'CarDamage2',
        'CurrentLap',
        'CurrentLapTime',
        'DRSAvailable',
        'DRSEnabled',
        'Flag_Blue',
        'Flag_Green',
        'Flag_White',
        'Flag_Yellow',
        'Fuel',
        'Gear',
        'Position',
        'SessionTimeLeft',
        'SessionTypeName',
        'SpeedKmh',
        'TCActive',
        'TCLevel',
        'TotalLaps',
        'TyreTemperatureFrontLeft',
        'TyreTemperatureFrontRight',
        'TyreTemperatureRearLeft',
        'TyreTemperatureRearRight',
        'TyreWearFrontLeft',
        'TyreWearFrontRight',
        'TyreWearRearLeft',
        'TyreWearRearRight',
      ].map(game),
      'GameRawData.mBrakeDamage01',
      'GameRawData.mBrakeDamage02',
      'GameRawData.mBrakeDamage03',
      'GameRawData.mBrakeDamage04',
      'GameRawData.mSuspensionDamage01',
      'GameRawData.mSuspensionDamage02',
      'GameRawData.mSuspensionDamage03',
      'GameRawData.mSuspensionDamage04',
      'PersistantTrackerPlugin.EstimatedLapTime_AllTimeBestBased',
      'PersistantTrackerPlugin.SessionBestLiveDeltaSeconds',
    ]);
    expect(result.inputs).toHaveLength(47);
  });

  it('types the inputs from the standard list, and the raw game data as unknown', () => {
    const types = new Map(result.inputs.map((input) => [input.name, input.type]));
    expect(types.get(game('SpeedKmh'))).toBe('decimal');
    expect(types.get(game('Gear'))).toBe('text');
    expect(types.get(game('SessionTimeLeft'))).toBe('duration');
    expect(types.get('GameRawData.mBrakeDamage03')).toBe('unknown');
    expect(result.inputs.filter((input) => input.type === 'unknown')).toHaveLength(8);
  });

  it('finds SpeedKmh in the Gear group', () => {
    const speed = result.inputs.find((input) => input.name === game('SpeedKmh'));
    expect(speed?.uses).toEqual([
      {
        location: {
          file: 'Revision Endurance.djson',
          screen: { index: 0, name: 'Main' },
          items: [
            { index: 0, name: 'Gear' },
            { index: 2, name: 'speed' },
          ],
          place: { kind: 'binding', property: 'Text' },
        },
        position: 0,
      },
    ]);
  });

  it('lists the 9 variables read, each defined', () => {
    expect(
      result.variables.map((variable) => [
        variable.file,
        variable.name,
        variable.declared,
        variable.passedBy.length,
        variable.reads.length,
      ]),
    ).toEqual([
      ['Revision Endurance.djson', 'EstimatedRemainingLaps', true, 0, 10],
      ['Brake Indicator.djson', 'Damage', true, 0, 2],
      ['Brake Indicator.djson', 'Temperature', true, 4, 6],
      ['Setting.djson', 'Flash', true, 3, 2],
      ['Setting.djson', 'Label', true, 3, 1],
      ['Setting.djson', 'Value', true, 3, 2],
      ['Timing Row.djson', 'Position', true, 4, 5],
      ['Tyre Indicator.djson', 'Temperature', true, 4, 6],
      ['Tyre Indicator.djson', 'Wear', true, 4, 1],
    ]);
  });

  it('lists the 8 leaderboard functions used and no hardware call', () => {
    expect(result.leaderboard.map((entry) => [entry.name, entry.uses.length])).toEqual([
      ['driveravailable', 1],
      ['driverbestlap', 3],
      ['driverclassposition', 3],
      ['drivercurrentlaphighprecision', 1],
      ['drivergaptoplayer', 1],
      ['driverlastlap', 6],
      ['drivershortname', 2],
      ['getopponentleaderboardposition_aheadbehind_playerclassonly', 1],
    ]);
    expect(result.hardware).toEqual([]);
    expect(result.dynamicInputs).toEqual([]);
  });

  it('reports Wear passed to each Brake Indicator, which reads Damage instead', () => {
    expect(
      result.problems.map((problem) => [
        problem.kind,
        problem.message,
        problem.location.items.map((step) => step.name).join('/'),
      ]),
    ).toEqual(
      ['RL', 'RR', 'FL', 'FR'].map((corner) => [
        'unused widget variable',
        'Wear is passed to Brake Indicator.djson, which never reads variable.Wear',
        `${corner}/Brake Indicator`,
      ]),
    );
  });
});
