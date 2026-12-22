import type { LeaderboardCar, LeaderboardSectors } from '../formula/leaderboard-field';
import type { FormulaValue } from '../formula/values';
import { formatDuration, parseDuration } from './temporal-text';

/** The keys of `LeaderboardCar` whose value type is exactly `V`. */
type KeysOf<V> = {
  [K in keyof LeaderboardCar]-?: [LeaderboardCar[K]] extends [V]
    ? [V] extends [LeaderboardCar[K]]
      ? K
      : never
    : never;
}[keyof LeaderboardCar];

export type TextKey = KeysOf<string | null>;
export type NumberKey = KeysOf<number | null>;
export type DurationKey = KeysOf<bigint | null>;
export type FlagKey = KeysOf<boolean | null>;

/** One optional car field edited by a plain control; empty means no value (null). */
export type CarField =
  | { readonly kind: 'text'; readonly key: TextKey; readonly label: string }
  | {
      readonly kind: 'number';
      readonly key: NumberKey;
      readonly label: string;
      readonly integer: boolean;
    }
  | { readonly kind: 'duration'; readonly key: DurationKey; readonly label: string }
  | { readonly kind: 'flag'; readonly key: FlagKey; readonly label: string };

const text = (key: TextKey, label: string): CarField => ({ kind: 'text', key, label });
const integer = (key: NumberKey, label: string): CarField => ({
  kind: 'number',
  key,
  label,
  integer: true,
});
const decimal = (key: NumberKey, label: string): CarField => ({
  kind: 'number',
  key,
  label,
  integer: false,
});
const duration = (key: DurationKey, label: string): CarField => ({ kind: 'duration', key, label });
const flag = (key: FlagKey, label: string): CarField => ({ kind: 'flag', key, label });

/**
 * Every car field the editor shows as a plain control, in `LeaderboardCar` order. The positions,
 * the player, `available`, the sectors and the game-specific data have their own controls.
 */
export const CAR_FIELDS: readonly CarField[] = [
  text('name', 'Name'),
  text('shortName', 'Short name'),
  text('id', 'Id'),
  text('teamName', 'Team name'),
  text('carName', 'Car name'),
  text('carNumber', 'Car number'),
  text('className', 'Class'),
  text('classColor', 'Class colour'),
  text('classTextColor', 'Class text colour'),
  text('licence', 'Licence'),
  text('category', 'Category'),
  integer('iRating', 'iRating'),
  text('frontTyreCompound', 'Front tyre compound'),
  integer('positionGain', 'Position gain'),
  integer('classPositionGain', 'Class position gain'),
  integer('currentLap', 'Current lap'),
  decimal('currentLapHighPrecision', 'Current lap (with progress)'),
  integer('currentSector', 'Current sector'),
  decimal('trackPositionPercent', 'Track position (0–1)'),
  duration('bestLapTime', 'Best lap'),
  duration('lastLapTime', 'Last lap'),
  duration('currentLapTime', 'Current lap time'),
  decimal('deltaToPlayer', 'Delta to player (s)'),
  decimal('deltaToBest', 'Delta to best (s)'),
  decimal('gapToLeader', 'Gap to leader (s)'),
  decimal('gapToPlayer', 'Gap to player (s)'),
  decimal('gapToClassLeader', 'Gap to class leader (s)'),
  decimal('relativeGapToPlayer', 'Relative gap to player (s)'),
  decimal('relativeDistanceToPlayer', 'Relative distance to player'),
  integer('lapsToLeader', 'Laps to leader'),
  integer('lapsToClassLeader', 'Laps to class leader'),
  decimal('lapsSincePitOut', 'Laps since pit out'),
  integer('pitCount', 'Pit count'),
  duration('lastPitDuration', 'Last pit duration'),
  flag('inPit', 'In pit'),
  flag('inPitLane', 'In pit lane'),
  flag('inGarage', 'In garage'),
];

export const SECTOR_SERIES: readonly { key: keyof LeaderboardSectors; label: string }[] = [
  { key: 'currentLap', label: 'Sectors, current lap' },
  { key: 'lastLap', label: 'Sectors, last lap' },
  { key: 'best', label: 'Sectors, best' },
  { key: 'bestLap', label: 'Sectors, best lap' },
];

export function withText(car: LeaderboardCar, key: TextKey, value: string): LeaderboardCar {
  return { ...car, [key]: value === '' ? null : value };
}

export function withNumber(
  car: LeaderboardCar,
  key: NumberKey,
  value: number | null,
): LeaderboardCar {
  return { ...car, [key]: value };
}

export function withDuration(
  car: LeaderboardCar,
  key: DurationKey,
  value: bigint | null,
): LeaderboardCar {
  return { ...car, [key]: value };
}

export function withFlag(car: LeaderboardCar, key: FlagKey, value: boolean | null): LeaderboardCar {
  return { ...car, [key]: value };
}

export function withSectors(
  car: LeaderboardCar,
  key: keyof LeaderboardSectors,
  value: readonly (bigint | null)[],
): LeaderboardCar {
  return { ...car, sectors: { ...car.sectors, [key]: value } };
}

/** A duration as `m:ss.fff`, or empty for no value. */
export function formatOptionalDuration(ticks: bigint | null): string {
  return ticks === null ? '' : formatDuration(ticks);
}

/** `m:ss.fff` as ticks, empty as no value (null); undefined if invalid. */
export function parseOptionalDuration(text: string): bigint | null | undefined {
  return text.trim() === '' ? null : parseDuration(text);
}

/** Sector times as comma-separated `m:ss.fff`, an empty entry for a missing one. */
export function formatSectors(sectors: readonly (bigint | null)[]): string {
  return sectors.map(formatOptionalDuration).join(', ');
}

/** Reads `formatSectors`'s text; empty text is no sectors. Undefined if an entry is invalid. */
export function parseSectors(text: string): (bigint | null)[] | undefined {
  if (text.trim() === '') return [];
  const sectors = text.split(',').map(parseOptionalDuration);
  return sectors.every((sector) => sector !== undefined) ? sectors : undefined;
}

/** Game-specific data as `key=value` lines. */
export function formatGameData(data: ReadonlyMap<string, FormulaValue>): string {
  return [...data].map(([key, value]) => `${key}=${showValue(value)}`).join('\n');
}

/**
 * Reads `key=value` lines (blank lines ignored) as text values; undefined for a line without a
 * key or `=`, or a repeated key.
 */
export function parseGameData(text: string): Map<string, FormulaValue> | undefined {
  const data = new Map<string, FormulaValue>();
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    const equals = line.indexOf('=');
    const key = line.slice(0, equals).trim();
    if (equals < 0 || key === '' || data.has(key)) return undefined;
    data.set(key, line.slice(equals + 1).trim());
  }
  return data;
}

// The editor only writes text values; others (none are generated today) are shown as their raw
// number or ticks and become text once edited.
function showValue(value: FormulaValue): string {
  if (value === null || typeof value !== 'object') return String(value ?? '');
  if ('ticks' in value) return String(value.ticks);
  if ('value' in value) return String(value.value);
  return `${String(value.coefficient)}e-${String(value.scale)}`;
}
