import { describe, expect, it } from 'vitest';
import { createDefaultLeaderboardField, type LeaderboardCar } from '../formula/leaderboard-field';
import { int32, type FormulaValue } from '../formula/values';
import {
  CAR_FIELDS,
  formatGameData,
  formatOptionalDuration,
  formatSectors,
  parseGameData,
  parseOptionalDuration,
  parseSectors,
  SECTOR_SERIES,
  withDuration,
  withFlag,
  withNumber,
  withSectors,
  withText,
} from './car-fields';

const generated = createDefaultLeaderboardField()[0];
if (generated === undefined) throw new Error('The generated field has no cars');
const car: LeaderboardCar = generated;

describe('CAR_FIELDS', () => {
  it('with the dedicated controls, covers every field of a car once', () => {
    const dedicated = [
      'position',
      'classPosition',
      'isPlayer',
      'available',
      'sectors',
      'gameSpecificData',
    ];
    const keys = [...CAR_FIELDS.map((field) => field.key), ...dedicated];
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.toSorted()).toEqual(Object.keys(car).toSorted());
    expect(SECTOR_SERIES.map(({ key }) => key).toSorted()).toEqual(
      Object.keys(car.sectors).toSorted(),
    );
  });
});

describe('editing a field', () => {
  it('sets a text, empty text meaning no value', () => {
    expect(withText(car, 'name', 'Ada Vance').name).toBe('Ada Vance');
    expect(withText(car, 'classColor', '#FF0000').classColor).toBe('#FF0000');
    expect(withText(car, 'teamName', '').teamName).toBeNull();
  });

  it('sets a number or no value', () => {
    expect(withNumber(car, 'gapToLeader', 3.25).gapToLeader).toBe(3.25);
    expect(withNumber(car, 'iRating', null).iRating).toBeNull();
  });

  it('sets a duration or no value', () => {
    expect(withDuration(car, 'bestLapTime', 905_000_000n).bestLapTime).toBe(905_000_000n);
    expect(withDuration(car, 'lastPitDuration', null).lastPitDuration).toBeNull();
  });

  it('sets a yes/no field or no value', () => {
    expect(withFlag(car, 'inPit', true).inPit).toBe(true);
    expect(withFlag(car, 'inGarage', null).inGarage).toBeNull();
  });

  it('sets one sector series and keeps the others', () => {
    const edited = withSectors(car, 'best', [1n, null]);
    expect(edited.sectors.best).toEqual([1n, null]);
    expect(edited.sectors.lastLap).toBe(car.sectors.lastLap);
  });

  it('leaves the other fields alone', () => {
    const edited = withText(car, 'name', 'Ada Vance');
    expect({ ...edited, name: car.name }).toEqual(car);
    expect(car.name).toBe('Maya Reed');
  });
});

describe('optional durations', () => {
  it('reuse the m:ss.fff text of test values', () => {
    expect(formatOptionalDuration(905_000_000n)).toBe('1:30.500');
    expect(parseOptionalDuration('1:30.5')).toBe(905_000_000n);
    expect(parseOptionalDuration('-0:01.250')).toBe(-12_500_000n);
  });

  it('read empty text as no value and reject anything else', () => {
    expect(formatOptionalDuration(null)).toBe('');
    expect(parseOptionalDuration('  ')).toBeNull();
    expect(parseOptionalDuration('90.5')).toBeUndefined();
  });
});

describe('sectors as text', () => {
  it('lists each split, empty for a missing one', () => {
    expect(formatSectors([294_000_000n, null, 300_000_000n])).toBe('0:29.400, , 0:30.000');
    expect(formatSectors([])).toBe('');
  });

  it('read back what they show', () => {
    expect(parseSectors('0:29.400, , 0:30.000')).toEqual([294_000_000n, null, 300_000_000n]);
    expect(parseSectors('0:29.4,')).toEqual([294_000_000n, null]);
    expect(parseSectors(' ')).toEqual([]);
  });

  it('reject an invalid split', () => {
    expect(parseSectors('0:29.400, 29.5')).toBeUndefined();
  });
});

describe('game-specific data as text', () => {
  it('shows key=value lines', () => {
    expect(
      formatGameData(
        new Map<string, FormulaValue>([
          ['Tyre', 'Soft'],
          ['Lap', int32(3)],
        ]),
      ),
    ).toBe('Tyre=Soft\nLap=3');
  });

  it('reads lines as text values, ignoring blank lines', () => {
    expect(parseGameData('Tyre = Soft\n\nNote=a=b\n')).toEqual(
      new Map([
        ['Tyre', 'Soft'],
        ['Note', 'a=b'],
      ]),
    );
    expect(parseGameData('')).toEqual(new Map());
  });

  it('rejects a line without a key or =, and a repeated key', () => {
    expect(parseGameData('Tyre')).toBeUndefined();
    expect(parseGameData('=Soft')).toBeUndefined();
    expect(parseGameData('Tyre=Soft\nTyre=Hard')).toBeUndefined();
  });
});
