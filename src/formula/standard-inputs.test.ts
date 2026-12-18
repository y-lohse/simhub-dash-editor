import { describe, expect, it } from 'vitest';
import { standardInputs } from './standard-inputs';

const gameDataPrefix = 'DataCorePlugin.GameData.';

const allowedTypes = ['integer', 'decimal', 'boolean', 'text', 'duration', 'date'];

describe('standard inputs', () => {
  it('keeps dashboard and qualified names unique regardless of case', () => {
    const names = new Set<string>();
    for (const { name, fullName } of standardInputs) {
      for (const spelling of new Set([name.toLowerCase(), fullName.toLowerCase()])) {
        expect(names.has(spelling), `Duplicate input name: ${spelling}`).toBe(false);
        names.add(spelling);
      }
    }
  });

  it('gives each input a supported type, a description and a source, marked assumed', () => {
    for (const { name, fullName, type, description, source, status } of standardInputs) {
      expect(name.trim()).not.toBe('');
      expect(fullName.trim()).not.toBe('');
      expect(allowedTypes, name).toContain(type);
      expect(description.trim(), name).not.toBe('');
      expect(source.trim(), name).not.toBe('');
      expect(status, name).toBe('assumed');
    }
  });

  it('qualifies game data by prefixing the short name and does not shorten built-ins', () => {
    for (const { name, fullName } of standardInputs) {
      if (fullName.startsWith(gameDataPrefix)) {
        expect(fullName, name).toBe(`${gameDataPrefix}${name}`);
      } else {
        expect(fullName, name).toMatch(/^(DataCorePlugin|PersistantTrackerPlugin)\./);
        expect(name).toBe(fullName);
      }
    }
  });

  it.each([
    ['SpeedKmh', 'DataCorePlugin.GameData.SpeedKmh', 'decimal'],
    ['Rpms', 'DataCorePlugin.GameData.Rpms', 'decimal'],
    ['Gear', 'DataCorePlugin.GameData.Gear', 'text'],
    ['CurrentLapTime', 'DataCorePlugin.GameData.CurrentLapTime', 'duration'],
    ['Flag_Yellow', 'DataCorePlugin.GameData.Flag_Yellow', 'integer'],
    ['Spectating', 'DataCorePlugin.GameData.Spectating', 'boolean'],
    [
      'BestLapOpponent.BestLapTime',
      'DataCorePlugin.GameData.BestLapOpponent.BestLapTime',
      'duration',
    ],
    [
      'DataCorePlugin.Computed.Fuel_RemainingLaps',
      'DataCorePlugin.Computed.Fuel_RemainingLaps',
      'decimal',
    ],
    [
      'DataCorePlugin.Computed.Fuel_RemainingTime',
      'DataCorePlugin.Computed.Fuel_RemainingTime',
      'duration',
    ],
    ['DataCorePlugin.CurrentDateTime', 'DataCorePlugin.CurrentDateTime', 'date'],
    [
      'PersistantTrackerPlugin.PreviousLap_09',
      'PersistantTrackerPlugin.PreviousLap_09',
      'duration',
    ],
    [
      'PersistantTrackerPlugin.PreviousLap_00_IsCurrentSession',
      'PersistantTrackerPlugin.PreviousLap_00_IsCurrentSession',
      'integer',
    ],
  ])('records %s as %s with type %s', (name, fullName, type) => {
    expect(standardInputs).toContainEqual(expect.objectContaining({ name, fullName, type }));
  });
});
