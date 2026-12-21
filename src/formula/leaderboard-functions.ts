import { toBoolean, toInteger } from './conversions';
import { formatValue } from './format-value';
import type { FormulaFunction } from './function-table';
import type { LeaderboardCar, LeaderboardSectors } from './leaderboard-field';
import { double, int32, problem, type FormulaValue } from './values';

type DriverReader = (car: LeaderboardCar, field: readonly LeaderboardCar[]) => FormulaValue;
type SectorSeries = keyof LeaderboardSectors;

function time(ticks: bigint | null): FormulaValue {
  return ticks === null ? null : { kind: 'timespan', ticks };
}

function integer(value: number | null): FormulaValue {
  return value === null ? null : int32(value);
}

function decimal(value: number | null): FormulaValue {
  return value === null ? null : double(value);
}

function combinedGap(laps: number | null, seconds: number | null): FormulaValue {
  if (laps !== null && laps > 0) return `+${String(laps)} ${laps === 1 ? 'lap' : 'laps'}`;
  if (seconds === null) return null;
  const text = formatValue(double(seconds), '0.00');
  return typeof text === 'string' ? (seconds > 0 ? `+${text}` : text) : null;
}

const driverReaders = new Map<string, DriverReader>([
  ['available', (car) => car.available],
  ['bestlap', (car) => time(car.bestLapTime)],
  ['carclass', (car) => car.className],
  ['carclasscolor', (car) => car.classColor],
  ['carclasstextcolor', (car) => car.classTextColor],
  ['carname', (car) => car.carName],
  ['carnumber', (car) => car.carNumber],
  ['category', (car) => car.category],
  ['classposition', (car) => int32(car.classPosition)],
  ['currentlap', (car) => integer(car.currentLap)],
  ['currentlaphighprecision', (car) => decimal(car.currentLapHighPrecision)],
  ['currentlaptime', (car) => time(car.currentLapTime)],
  ['currentsector', (car) => integer(car.currentSector)],
  ['deltatobest', (car) => decimal(car.deltaToBest)],
  ['deltatoplayer', (car) => decimal(car.deltaToPlayer)],
  ['fronttyrecompound', (car) => car.frontTyreCompound],
  ['gaptoclassleader', (car) => decimal(car.gapToClassLeader)],
  [
    'gaptoclassleadercombined',
    (car, field) => {
      const player = playerCar(field);
      if (!player) return null;
      if (car.className === player.className)
        return combinedGap(car.lapsToClassLeader, car.gapToClassLeader);
      const leader = field.find((entry) => entry.className === player.className);
      const gap = car.gapToLeader ?? (field[0] === car ? 0 : null);
      const reference = leader?.gapToLeader ?? (leader && leader === field[0] ? 0 : null);
      return combinedGap(
        car.lapsToClassLeader,
        gap != null && reference != null ? gap - reference : null,
      );
    },
  ],
  ['gaptoleader', (car) => decimal(car.gapToLeader)],
  ['gaptoleadercombined', (car) => combinedGap(car.lapsToLeader, car.gapToLeader)],
  ['gaptoplayer', (car) => decimal(car.gapToPlayer)],
  ['id', (car) => car.id],
  ['iracingirating', (car) => integer(car.iRating)],
  ['iscarinpit', (car) => car.inPit],
  ['iscarinpitlane', (car) => car.inPitLane],
  ['iscaringarage', (car) => car.inGarage],
  ['isplayer', (car) => car.isPlayer],
  ['lapsdonesincelastpitout', (car) => decimal(car.lapsSincePitOut)],
  ['lapstoclassleader', (car) => integer(car.lapsToClassLeader)],
  ['lapstoleader', (car) => integer(car.lapsToLeader)],
  ['lastlap', (car) => time(car.lastLapTime)],
  ['licencestring', (car) => car.licence],
  ['name', (car) => car.name],
  ['pitcount', (car) => integer(car.pitCount)],
  ['pitlastduration', (car) => time(car.lastPitDuration)],
  ['position', (car) => int32(car.position)],
  ['positiongain', (car) => integer(car.positionGain)],
  ['positiongainclass', (car) => integer(car.classPositionGain)],
  ['relativedistancetoplayer', (car) => decimal(car.relativeDistanceToPlayer)],
  ['relativegaptoplayer', (car) => decimal(car.relativeGapToPlayer)],
  ['shortname', (car) => car.shortName],
  ['teamname', (car) => car.teamName],
  ['trackpositionpercent', (car) => decimal(car.trackPositionPercent)],
]);

const sectorSeries = new Map<string, SectorSeries>([
  ['currentlap', 'currentLap'],
  ['lastlap', 'lastLap'],
  ['best', 'best'],
  ['bestlap', 'bestLap'],
]);

function intArgument(value: FormulaValue): number | undefined {
  const integer = toInteger(value, -2147483648n, 2147483647n);
  return integer === undefined ? undefined : Number(integer);
}

function playerCar(field: readonly LeaderboardCar[]): LeaderboardCar | undefined {
  return field.find((car) => car.isPlayer);
}

function classCars(field: readonly LeaderboardCar[], player: LeaderboardCar | undefined) {
  return player ? field.filter((car) => car.className === player.className) : [];
}

function row(field: readonly LeaderboardCar[], car: LeaderboardCar | undefined): FormulaValue {
  return car ? int32(field.indexOf(car) + 1) : null;
}

function sectorTime(
  sector: number,
  includePrevious: boolean,
  read: (index: number) => bigint | null,
) {
  if (sector < 1) return null;
  let sum = 0n;
  for (let index = includePrevious ? 0 : sector - 1; index < sector; index++) {
    const ticks = read(index);
    if (ticks === null) return null;
    sum += ticks;
  }
  return time(sum);
}

function fastest(cars: readonly LeaderboardCar[], read: (car: LeaderboardCar) => bigint | null) {
  let winner: { car: LeaderboardCar; ticks: bigint } | undefined;
  for (const car of cars) {
    const ticks = read(car);
    if (ticks !== null && ticks > 0n && (!winner || ticks < winner.ticks)) winner = { car, ticks };
  }
  return winner;
}

const bestLap = (car: LeaderboardCar) => car.bestLapTime;

export const driverField: FormulaFunction = function* ({ name, arg, inputs }) {
  const read = driverReaders.get(name.slice('driver'.length));
  if (!read) return problem(`Unknown driver field: ${name}`);
  const position = intArgument(yield* arg(0));
  if (position === undefined) return problem(`${name} position must convert to Int32`);
  const field = inputs.field ?? [];
  const car = field[position - 1];
  return car ? read(car, field) : null;
};

export const driverSector: FormulaFunction = function* ({ name, arg, inputs }) {
  const series = sectorSeries.get(name.slice('driversector'.length));
  if (!series) return problem(`Unknown driver sector field: ${name}`);
  const position = intArgument(yield* arg(0));
  if (position === undefined) return problem(`${name} position must convert to Int32`);
  const sector = intArgument(yield* arg(1));
  if (sector === undefined) return problem(`${name} sector must convert to Int32`);
  const includePrevious = toBoolean(yield* arg(2));
  if (includePrevious === undefined)
    return problem(`${name} includePrevious must convert to Boolean`);
  const splits = inputs.field?.[position - 1]?.sectors[series];
  return splits && sector <= splits.length
    ? sectorTime(sector, includePrevious, (index) => splits[index] ?? null)
    : null;
};

export const driverGameSpecificData: FormulaFunction = function* ({ arg, inputs }) {
  const position = intArgument(yield* arg(0));
  if (position === undefined)
    return problem('drivergamespecificdata position must convert to Int32');
  const key = yield* arg(1);
  if (typeof key !== 'string') return problem('drivergamespecificdata key must be text');
  return inputs.field?.[position - 1]?.gameSpecificData.get(key) ?? null;
};

export const isPlayer: FormulaFunction = function* ({ arg, inputs }) {
  const position = intArgument(yield* arg(0));
  if (position === undefined) return problem('isplayer position must convert to Int32');
  return inputs.field?.[position - 1]?.isPlayer ?? false;
};

// eslint-disable-next-line require-yield -- Dispatch uses generators even for zero-argument calls.
export const playerPosition: FormulaFunction = function* ({ inputs }) {
  const field = inputs.field ?? [];
  return row(field, playerCar(field));
};

export const playerClassPosition: FormulaFunction = function* ({ name, arg, inputs }) {
  const position = intArgument(yield* arg(0));
  if (position === undefined) return problem(`${name} position must convert to Int32`);
  const field = inputs.field ?? [];
  return row(field, classCars(field, playerCar(field))[position - 1]);
};

export function aheadBehind(classOnly: boolean): FormulaFunction {
  return function* ({ name, arg, inputs }) {
    const offset = intArgument(yield* arg(0));
    if (offset === undefined) return problem(`${name} offset must convert to Int32`);
    const field = inputs.field ?? [];
    const player = playerCar(field);
    if (!player || offset === 0) return row(field, player);
    const cars = classOnly ? classCars(field, player) : field;
    const neighbours = cars.flatMap((car) => {
      const gap = car.relativeGapToPlayer;
      return car !== player && car.available && gap !== null && Math.sign(gap) === Math.sign(offset)
        ? [{ car, distance: Math.abs(gap) }]
        : [];
    });
    neighbours.sort((left, right) => left.distance - right.distance);
    return row(field, neighbours[Math.abs(offset) - 1]?.car);
  };
}

export function bestLapPosition(classOnly: boolean): FormulaFunction {
  // eslint-disable-next-line require-yield -- The required dummy is not evaluated.
  return function* ({ name, inputs }) {
    const field = inputs.field ?? [];
    const cars = classOnly ? classCars(field, playerCar(field)) : field;
    const winner = fastest(cars, bestLap);
    return winner ? row(field, winner.car) : problem(`${name}: no best lap available`);
  };
}

export function bestSplit(classOnly: boolean, result: 'position' | 'time'): FormulaFunction {
  return function* ({ name, arg, inputs }) {
    const sector = intArgument(yield* arg(0));
    if (sector === undefined) return problem(`${name} sector must convert to Int32`);
    const field = inputs.field ?? [];
    const cars = classOnly ? classCars(field, playerCar(field)) : field;
    const winner = fastest(cars, (car) => car.sectors.best[sector - 1] ?? null);
    return result === 'position' ? row(field, winner?.car) : time(winner?.ticks ?? null);
  };
}

function classes(field: readonly LeaderboardCar[]) {
  const groups = new Map<string, { first: LeaderboardCar; count: number }>();
  for (const car of field) {
    if (car.className === null) continue;
    const group = groups.get(car.className);
    if (group) group.count++;
    else groups.set(car.className, { first: car, count: 1 });
  }
  return [...groups.values()];
}

// eslint-disable-next-line require-yield -- Dispatch uses generators even for zero-argument calls.
export const carClassCount: FormulaFunction = function* ({ inputs }) {
  return int32(classes(inputs.field ?? []).length);
};

export function carClassInfo(
  key: 'className' | 'classColor' | 'classTextColor' | 'count',
): FormulaFunction {
  return function* ({ name, arg, inputs }) {
    const index = intArgument(yield* arg(0));
    if (index === undefined) return problem(`${name} class index must convert to Int32`);
    const group = classes(inputs.field ?? [])[index - 1];
    return group ? (key === 'count' ? int32(group.count) : group.first[key]) : null;
  };
}

export function sessionSector(series: SectorSeries): FormulaFunction {
  return function* ({ name, arg, inputs }) {
    const sector = intArgument(yield* arg(0));
    if (sector === undefined) return problem(`${name} sector must convert to Int32`);
    const includePrevious = toBoolean(yield* arg(1));
    if (includePrevious === undefined)
      return problem(`${name} includePrevious must convert to Boolean`);
    const field = inputs.field ?? [];
    if (series === 'best') {
      return sectorTime(
        sector,
        includePrevious,
        (index) => fastest(field, (car) => car.sectors.best[index] ?? null)?.ticks ?? null,
      );
    }
    const car = series === 'bestLap' ? fastest(field, bestLap)?.car : playerCar(field);
    return sectorTime(sector, includePrevious, (index) => car?.sectors[series][index] ?? null);
  };
}
