// The test values of the Revision Endurance live baselines: a GT3 driver mid-field in a timed
// two-class endurance race, chosen so that most of the dashboard's formulas show something.
import type { LiveFrameRequest } from '../scripts/render/protocol';
import type { TestValue } from '../src/app/test-values';

type Car = LiveFrameRequest['field'][number];

const TICKS_PER_MS = 10_000n;
const EPOCH_TICKS = 621_355_968_000_000_000n;

function duration(minutes: number, seconds: number): bigint {
  return BigInt(Math.round((minutes * 60 + seconds) * 1000)) * TICKS_PER_MS;
}

const number = (value: number): TestValue => ({ type: 'number', value });
const ticks = (minutes: number, seconds: number): TestValue => ({
  type: 'duration',
  ticks: duration(minutes, seconds),
});

const PLAYER_GAP_TO_LEADER = 205.3;
const PLAYER_POSITION = 7;

const classes = {
  LMP2: { classColor: '#315EAD', classTextColor: '#FFFFFF', carName: 'Oreca 07' },
  GT3: { classColor: '#F4CB49', classTextColor: '#000000', carName: 'BMW M4 GT3' },
};

/** One row of the field; `lap` is its laps done, with the fraction of the current one. */
function car(
  position: number,
  classPosition: number,
  name: string,
  className: keyof typeof classes,
  best: bigint,
  last: bigint,
  lap: number,
  gapToLeader: number,
): Car {
  const lapStart = Math.floor(lap);
  const fraction = lap - lapStart;
  const isPlayer = position === PLAYER_POSITION;
  const gapToPlayer = Math.round((gapToLeader - PLAYER_GAP_TO_LEADER) * 1000) / 1000;
  return {
    position,
    classPosition,
    name,
    shortName: name.replace(/^(\w)\w+ /u, '$1. '),
    id: `car-${String(position)}`,
    teamName: className === 'LMP2' ? 'Apex Racing' : 'Northstar Motorsport',
    carNumber: String(20 + position),
    className,
    ...classes[className],
    licence: null,
    category: null,
    iRating: null,
    frontTyreCompound: 'Medium',
    positionGain: 0,
    classPositionGain: 0,
    currentLap: lapStart + 1,
    currentLapHighPrecision: lap,
    currentSector: fraction < 1 / 3 ? 1 : fraction < 2 / 3 ? 2 : 3,
    trackPositionPercent: fraction,
    bestLapTime: best,
    lastLapTime: last,
    currentLapTime: BigInt(Math.round(Number(last) * fraction)),
    deltaToPlayer: gapToPlayer,
    deltaToBest: Number(last - best) / 1e7,
    gapToLeader: position === 1 ? null : gapToLeader,
    gapToPlayer,
    gapToClassLeader: null,
    relativeGapToPlayer: gapToPlayer,
    relativeDistanceToPlayer: null,
    lapsToLeader: position === 1 ? null : 0,
    lapsToClassLeader: 0,
    lapsSincePitOut: 6 + fraction,
    pitCount: 1,
    lastPitDuration: duration(1, 4.2),
    isPlayer,
    available: true,
    inPit: false,
    inPitLane: false,
    inGarage: false,
    sectors: { currentLap: [], lastLap: [], best: [], bestLap: [] },
  };
}

/** 12 cars in 2 classes; the player is 7th overall, 3rd of 7 in GT3. */
const field: Car[] = [
  car(1, 1, 'Maya Reed', 'LMP2', duration(1, 38.412), duration(1, 39.105), 40.62, 0),
  car(2, 2, 'Leon Park', 'LMP2', duration(1, 38.733), duration(1, 39.48), 40.49, 12.8),
  car(3, 3, 'Eva Stone', 'LMP2', duration(1, 38.951), duration(1, 39.62), 40.3, 31.5),
  car(4, 1, 'Alex Cruz', 'GT3', duration(1, 46.204), duration(1, 46.981), 38.9, 148.2),
  car(5, 4, 'Sam Bell', 'LMP2', duration(1, 39.216), duration(1, 40.044), 39.76, 163),
  car(6, 2, 'Nora Fox', 'GT3', duration(1, 46.588), duration(1, 47.006), 38.55, 196.7),
  car(7, 3, 'Theo Martin', 'GT3', duration(1, 46.87), duration(1, 47.312), 38.47, 205.3),
  car(8, 4, 'Lina Costa', 'GT3', duration(1, 46.912), duration(1, 47.655), 38.45, 207.9),
  car(9, 5, 'Omar Haddad', 'LMP2', duration(1, 39.604), duration(2, 41.877), 39.27, 219.4),
  car(10, 5, 'Ivo Novak', 'GT3', duration(1, 47.105), duration(1, 47.9), 38.11, 241),
  car(11, 6, 'Kai Berg', 'GT3', duration(1, 47.33), duration(1, 48.217), 37.9, 266.6),
  car(12, 7, 'Rosa Klein', 'GT3', duration(1, 47.598), duration(1, 48.402), 37.61, 298.1),
];

/** Every input Revision Endurance reads, set; the clock stays on now. */
const setValues: Record<string, TestValue> = {
  'DataCorePlugin.Computed.Fuel_LitersPerLap': number(2.85),
  'DataCorePlugin.Computed.Fuel_RemainingLaps': number(21.9),
  'DataCorePlugin.CurrentDateTime': { type: 'date', now: true },
  'DataCorePlugin.GameData.ABSActive': number(0),
  'DataCorePlugin.GameData.ABSLevel': number(2),
  'DataCorePlugin.GameData.BrakeBias': number(54.5),
  'DataCorePlugin.GameData.BrakeTemperatureFrontLeft': number(640),
  'DataCorePlugin.GameData.BrakeTemperatureFrontRight': number(520),
  'DataCorePlugin.GameData.BrakeTemperatureRearLeft': number(380),
  'DataCorePlugin.GameData.BrakeTemperatureRearRight': number(120),
  'DataCorePlugin.GameData.CarDamage1': number(65),
  'DataCorePlugin.GameData.CarDamage2': number(20),
  'DataCorePlugin.GameData.CurrentLap': number(39),
  'DataCorePlugin.GameData.CurrentLapTime': ticks(0, 51.274),
  'DataCorePlugin.GameData.DRSAvailable': number(1),
  'DataCorePlugin.GameData.DRSEnabled': number(0),
  'DataCorePlugin.GameData.Flag_Blue': number(1),
  'DataCorePlugin.GameData.Flag_Green': number(0),
  'DataCorePlugin.GameData.Flag_White': number(0),
  'DataCorePlugin.GameData.Flag_Yellow': number(1),
  'DataCorePlugin.GameData.Fuel': number(62.4),
  'DataCorePlugin.GameData.Gear': { type: 'text', value: '4' },
  'DataCorePlugin.GameData.Position': number(PLAYER_POSITION),
  'DataCorePlugin.GameData.SessionTimeLeft': ticks(72, 34),
  'DataCorePlugin.GameData.SessionTypeName': { type: 'text', value: 'RACE' },
  'DataCorePlugin.GameData.SpeedKmh': number(213.4),
  'DataCorePlugin.GameData.TCActive': number(1),
  'DataCorePlugin.GameData.TCLevel': number(4),
  'DataCorePlugin.GameData.TotalLaps': number(0),
  'DataCorePlugin.GameData.TyreTemperatureFrontLeft': number(88),
  'DataCorePlugin.GameData.TyreTemperatureFrontRight': number(84),
  'DataCorePlugin.GameData.TyreTemperatureRearLeft': number(72),
  'DataCorePlugin.GameData.TyreTemperatureRearRight': number(45),
  'DataCorePlugin.GameData.TyreWearFrontLeft': number(87.6),
  'DataCorePlugin.GameData.TyreWearFrontRight': number(84.2),
  'DataCorePlugin.GameData.TyreWearRearLeft': number(91.3),
  'DataCorePlugin.GameData.TyreWearRearRight': number(89.8),
  'GameRawData.mBrakeDamage01': number(0.35),
  'GameRawData.mBrakeDamage02': number(0),
  'GameRawData.mBrakeDamage03': number(0),
  'GameRawData.mBrakeDamage04': number(0),
  'GameRawData.mSuspensionDamage01': number(0),
  'GameRawData.mSuspensionDamage02': number(0),
  'GameRawData.mSuspensionDamage03': number(0.1),
  'GameRawData.mSuspensionDamage04': number(0),
  'PersistantTrackerPlugin.EstimatedLapTime_AllTimeBestBased': ticks(1, 46.5),
  'PersistantTrackerPlugin.SessionBestLiveDeltaSeconds': number(0.384),
};

/** 2026-06-13 14:32:07 on the local wall clock. */
const nowTicks = BigInt(Date.UTC(2026, 5, 13, 14, 32, 7)) * TICKS_PER_MS + EPOCH_TICKS;

/**
 * The flags blink every 800 ms, the left one inverted: at 400 ms the right flag is in its on
 * phase and the left one off; at 1200 ms the other way round.
 */
export const RIGHT_FLAG_ON_MS = 400;
export const LEFT_FLAG_ON_MS = 1200;

export function revisionEnduranceLive(
  gameState: LiveFrameRequest['gameState'],
  nowMs: number,
): LiveFrameRequest {
  return { gameState, setValues, field, nowTicks, nowMs, random: 0.5 };
}
