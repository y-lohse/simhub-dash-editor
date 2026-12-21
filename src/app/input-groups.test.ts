import { describe, expect, it } from 'vitest';
import type { StandardInputType } from '../formula/standard-inputs';
import type { InputUse } from '../model/input-finder';
import { groupInputs, inputLabel } from './input-groups';

const input = (name: string, type: StandardInputType | 'unknown'): InputUse => ({
  name,
  type,
  uses: [],
});

const names = (inputs: readonly InputUse[]) => inputs.map((entry) => entry.name);

describe('groupInputs', () => {
  it('sorts inputs into the panel groups, in panel order', () => {
    const groups = groupInputs([
      input('DataCorePlugin.Computed.Fuel_LitersPerLap', 'decimal'),
      input('DataCorePlugin.GameData.NoSuchInput', 'unknown'),
      input('GameRawData.Telemetry.Flag', 'unknown'),
      input('DataCorePlugin.CurrentDateTime', 'date'),
      input('DataCorePlugin.GameData.SpeedKmh', 'decimal'),
      input('PersistantTrackerPlugin.EstimatedLapTime', 'duration'),
      input('IRacingExtraProperties.iRacing_Fuel', 'unknown'),
      input('PersistantTrackerPlugin.Unrecorded', 'unknown'),
    ]);
    expect(groups.map((group) => [group.name, names(group.inputs)])).toEqual([
      ['Game data', ['DataCorePlugin.GameData.SpeedKmh']],
      [
        'SimHub computed values',
        [
          'DataCorePlugin.Computed.Fuel_LitersPerLap',
          'DataCorePlugin.CurrentDateTime',
          'PersistantTrackerPlugin.EstimatedLapTime',
        ],
      ],
      [
        'Other plugins and raw game data',
        ['GameRawData.Telemetry.Flag', 'IRacingExtraProperties.iRacing_Fuel'],
      ],
      [
        'Unknown type',
        ['DataCorePlugin.GameData.NoSuchInput', 'PersistantTrackerPlugin.Unrecorded'],
      ],
    ]);
  });

  it('leaves out empty groups', () => {
    expect(groupInputs([]).length).toBe(0);
    expect(groupInputs([input('GameRawData.Speed', 'unknown')]).map((group) => group.name)).toEqual(
      ['Other plugins and raw game data'],
    );
  });

  it('needs the plugin name as a prefix, not anywhere in the name', () => {
    expect(
      groupInputs([input('MyPlugin.DataCorePlugin.GameData.SpeedKmh', 'decimal')]).map(
        (group) => group.name,
      ),
    ).toEqual(['Other plugins and raw game data']);
  });
});

describe('inputLabel', () => {
  it('drops the game data prefix only', () => {
    expect(inputLabel('DataCorePlugin.GameData.SpeedKmh')).toBe('SpeedKmh');
    expect(inputLabel('DataCorePlugin.Computed.Fuel_Percent')).toBe(
      'DataCorePlugin.Computed.Fuel_Percent',
    );
    expect(inputLabel('GameRawData.Flag')).toBe('GameRawData.Flag');
  });
});
