import { describe, expect, it } from 'vitest';
import { evaluateFormula } from './evaluate-formula';
import { createDefaultLeaderboardField, type LeaderboardCar } from './leaderboard-field';
import { parseFormula } from './parse-formula';
import { testFormulaContext } from './test-fixtures/formula-context';
import type { FormulaValue } from './values';

const int = (value: number): FormulaValue => ({ kind: 'int32', value });
const number = (value: number): FormulaValue => ({ kind: 'double', value });
const span = (ticks: bigint): FormulaValue => ({ kind: 'timespan', ticks });

const alpha: LeaderboardCar = {
  position: 11,
  classPosition: 4,
  name: 'Rae Moss',
  shortName: 'R. Moss',
  id: 'moss-7',
  teamName: 'Orange Racing',
  carName: 'Porsche 911',
  carNumber: '007',
  className: 'GT3',
  classColor: '#AF3F00',
  classTextColor: '#FFFFFF',
  licence: 'A 3.75',
  category: 'Gold',
  iRating: 2604,
  frontTyreCompound: 'Wet',
  positionGain: -3,
  classPositionGain: 2,
  currentLap: 15,
  currentLapHighPrecision: 14.875,
  currentSector: 3,
  trackPositionPercent: 0.875,
  bestLapTime: 105n,
  lastLapTime: 112n,
  currentLapTime: 77n,
  deltaToPlayer: -2.6,
  deltaToBest: 0.37,
  gapToLeader: 13.75,
  gapToPlayer: -9.75,
  gapToClassLeader: -2.5,
  relativeGapToPlayer: -4.25,
  relativeDistanceToPlayer: -120,
  lapsToLeader: 2,
  lapsToClassLeader: 0,
  lapsSincePitOut: 2.875,
  pitCount: 3,
  lastPitDuration: 55n,
  isPlayer: false,
  available: true,
  inPit: true,
  inPitLane: false,
  inGarage: true,
  sectors: {
    currentLap: [24n, 32n, null],
    lastLap: [25n, 39n, 48n],
    best: [20n, 30n, 35n],
    bestLap: [23n, 35n, 47n],
  },
  gameSpecificData: new Map<string, FormulaValue>([
    ['CarIdx', int(17)],
    ['Note', 'guest'],
    ['Null', null],
  ]),
};

const beta: LeaderboardCar = {
  ...alpha,
  className: 'LMP2',
  classColor: '#B9E8FA',
  classTextColor: '#000000',
  gameSpecificData: new Map(),
};

const field: readonly LeaderboardCar[] = [
  alpha,
  {
    ...beta,
    position: 2,
    classPosition: 1,
    name: 'Yuki Aoki',
    relativeGapToPlayer: 6,
    bestLapTime: null,
    sectors: { ...beta.sectors, best: [null, 27n, null] },
  },
  {
    ...alpha,
    position: 3,
    classPosition: 2,
    name: 'Mila Day',
    isPlayer: true,
    relativeGapToPlayer: 0,
    bestLapTime: 101n,
    sectors: {
      currentLap: [26n, 33n, null],
      lastLap: [27n, 36n, 45n],
      best: [21n, 28n, 34n],
      bestLap: [25n, 33n, 43n],
    },
  },
  {
    ...beta,
    position: 4,
    classPosition: 2,
    name: 'Ada Sun',
    relativeGapToPlayer: -1,
    bestLapTime: 83n,
    gapToLeader: 22.25,
    lapsToClassLeader: 0,
    sectors: { ...beta.sectors, best: [18n, 31n, 33n], bestLap: [19n, 30n, 34n] },
  },
  {
    ...beta,
    position: 5,
    classPosition: 3,
    name: 'Pat Long',
    relativeGapToPlayer: 1,
    bestLapTime: 0n,
    sectors: { ...beta.sectors, best: [19n, 23n, 0n] },
  },
  {
    ...alpha,
    position: 6,
    classPosition: 3,
    name: 'Kim Nash',
    relativeGapToPlayer: 3,
    bestLapTime: 96n,
    sectors: { ...alpha.sectors, best: [22n, 29n, 32n] },
  },
];

function evaluate(source: string, cars = field) {
  const parsed = parseFormula(source);
  if ('error' in parsed) throw new Error(parsed.error.message);
  return evaluateFormula(parsed, testFormulaContext({ field: cars }));
}

describe('driver fields', () => {
  it.each<[string, FormulaValue]>([
    ['available', true],
    ['bestlap', span(105n)],
    ['carclass', 'GT3'],
    ['carclasscolor', '#AF3F00'],
    ['carclasstextcolor', '#FFFFFF'],
    ['carname', 'Porsche 911'],
    ['carnumber', '007'],
    ['category', 'Gold'],
    ['classposition', int(4)],
    ['currentlap', int(15)],
    ['currentlaphighprecision', number(14.875)],
    ['currentlaptime', span(77n)],
    ['currentsector', int(3)],
    ['deltatobest', number(0.37)],
    ['deltatoplayer', number(-2.6)],
    ['fronttyrecompound', 'Wet'],
    ['gaptoclassleader', number(-2.5)],
    ['gaptoclassleadercombined', '-2.50'],
    ['gaptoleader', number(13.75)],
    ['gaptoleadercombined', '+2 laps'],
    ['gaptoplayer', number(-9.75)],
    ['id', 'moss-7'],
    ['iracingirating', int(2604)],
    ['iscarinpit', true],
    ['iscarinpitlane', false],
    ['iscaringarage', true],
    ['isplayer', false],
    ['lapsdonesincelastpitout', number(2.875)],
    ['lapstoclassleader', int(0)],
    ['lapstoleader', int(2)],
    ['lastlap', span(112n)],
    ['licencestring', 'A 3.75'],
    ['name', 'Rae Moss'],
    ['pitcount', int(3)],
    ['pitlastduration', span(55n)],
    ['position', int(11)],
    ['positiongain', int(-3)],
    ['positiongainclass', int(2)],
    ['relativedistancetoplayer', number(-120)],
    ['relativegaptoplayer', number(-4.25)],
    ['shortname', 'R. Moss'],
    ['teamname', 'Orange Racing'],
    ['trackpositionpercent', number(0.875)],
  ])('reads driver%s from the row, preserving its value kind', (suffix, value) => {
    expect(evaluate(`DRIVER${suffix}(1)`)).toEqual({ value });
  });

  it.each<[string, FormulaValue]>([
    ['drivergaptoclassleadercombined(4)', '+8.50'],
    ['drivergaptoclassleadercombined(3)', '-2.50'],
    ["drivergamespecificdata(1, 'CarIdx')", int(17)],
    ["drivergamespecificdata(1, 'Note')", 'guest'],
    ["drivergamespecificdata(1, 'caridx')", null],
    ["drivergamespecificdata(1, 'Null')", null],
    ["drivergamespecificdata(2, 'CarIdx')", null],
    ['driverisplayer(3)', true],
    ['driverbestlap(2)', null],
    ['driverbestlap(5)', span(0n)],
    ['drivername(2)', 'Yuki Aoki'],
  ])('%s', (source, value) => {
    expect(evaluate(source)).toEqual({ value });
  });

  it.each([0, -1, 7])('handles missing row %s', (position) => {
    expect(evaluate(`drivername(${String(position)})`)).toEqual({ value: null });
    expect(evaluate(`driveravailable(${String(position)})`)).toEqual({ value: null });
    expect(evaluate(`driversectorbest(${String(position)}, 2, false)`)).toEqual({ value: null });
    expect(evaluate(`drivergamespecificdata(${String(position)}, 'CarIdx')`)).toEqual({
      value: null,
    });
    expect(evaluate(`isplayer(${String(position)})`)).toEqual({ value: false });
    expect(evaluate(`getopponentleaderboardposition_playerclassonly(${String(position)})`)).toEqual(
      {
        value: null,
      },
    );
    expect(evaluate(`getleaderboardcarclassname(${String(position)})`)).toEqual({ value: null });
  });
});

describe('sector times', () => {
  it.each<[string, FormulaValue]>([
    ['driversectorcurrentlap(1, 2, false)', span(32n)],
    ['driversectorcurrentlap(1, 2, true)', span(56n)],
    ['driversectorlastlap(1, 3, true)', span(112n)],
    ['driversectorlastlap(1, 3, false)', span(48n)],
    ['driversectorbest(1, 2, true)', span(50n)],
    ['driversectorbest(1, 2, false)', span(30n)],
    ['driversectorbestlap(1, 2, true)', span(58n)],
    ['driversectorbestlap(1, 2, false)', span(35n)],
    ['driversectorcurrentlap(1, 3, true)', null],
    ['driversectorbest(2, 2, true)', null],
    ['driversectorbest(2, 2, false)', span(27n)],
    ['driversectorbest(1, 0, false)', null],
    ['driversectorbest(1, -1, true)', null],
    ['driversectorbest(1, 4, false)', null],
    ['bestsectortime(2, false)', span(23n)],
    ['bestsectortime(2, true)', span(41n)],
    ['currentlapgetsectortime(2, true)', span(59n)],
    ['currentlapgetsectortime(2, false)', span(33n)],
    ['lastlapgetsectortime(2, true)', span(63n)],
    ['lastlapgetsectortime(2, false)', span(36n)],
    ['sessionbestlapgetsectortime(2, true)', span(49n)],
    ['sessionbestlapgetsectortime(2, false)', span(30n)],
    ['currentlapgetsectortime(3, false)', null],
    ['bestsectortime(4, false)', null],
  ])('%s', (source, value) => {
    expect(evaluate(source)).toEqual({ value });
  });
});

describe('leaderboard selectors', () => {
  it.each<[string, FormulaValue]>([
    ['getplayerleaderboardposition()', int(3)],
    ['isplayer(3)', true],
    ['isplayer(1)', false],
    ['getopponentleaderboardposition_playerclassonly(1)', int(1)],
    ['getopponentleaderboardposition_playerclassonly(2)', int(3)],
    ['getopponentleaderboardposition_playerclassonly(3)', int(6)],
    ['getopponentleaderboardposition_playerclassonly(4)', null],
    ['getopponentleaderboardposition_aheadbehind(0)', int(3)],
    ['getopponentleaderboardposition_aheadbehind(-1)', int(2)],
    ['getopponentleaderboardposition_aheadbehind(-2)', int(1)],
    ['getopponentleaderboardposition_aheadbehind(-3)', null],
    ['getopponentleaderboardposition_aheadbehind(1)', int(4)],
    ['getopponentleaderboardposition_aheadbehind(2)', int(5)],
    ['getopponentleaderboardposition_aheadbehind(3)', int(6)],
    ['getopponentleaderboardposition_aheadbehind(4)', null],
    ['getopponentleaderboardposition_aheadbehind_playerclassonly(0)', int(3)],
    ['getopponentleaderboardposition_aheadbehind_playerclassonly(-1)', int(1)],
    ['getopponentleaderboardposition_aheadbehind_playerclassonly(-2)', null],
    ['getopponentleaderboardposition_aheadbehind_playerclassonly(1)', int(6)],
    ['getopponentleaderboardposition_aheadbehind_playerclassonly(2)', null],
    ['getbestlapopponentleaderboardposition(0)', int(4)],
    ['getbestlapopponentleaderboardposition(unknown())', int(4)],
    ["getbestlapopponentleaderboardposition_playerclassonly('ignored')", int(6)],
    ['getbestsplitleaderboardposition(2)', int(5)],
    ['getbestsplitleaderboardposition_playerclassonly(2)', int(3)],
    ['getbestsplittime(2)', span(23n)],
    ['getbestsplittime_playerclassonly(2)', span(28n)],
    ['getbestsplitleaderboardposition(3)', int(6)],
    ['getbestsplittime(0)', null],
    ['getbestsplittime_playerclassonly(4)', null],
    ['getleaderboardcarclasscount()', int(2)],
    ['getleaderboardcarclassname(1)', 'GT3'],
    ['getleaderboardcarclassname(2)', 'LMP2'],
    ['getleaderboardcarclassname(3)', null],
    ['getleaderboardcarclasscolor(2)', '#B9E8FA'],
    ['getleaderboardcarclasstextcolor(2)', '#000000'],
    ['getleaderboardcarclassopponentscount(1)', int(3)],
    ['getleaderboardcarclassopponentscount(2)', int(3)],
    ['getleaderboardcarclassopponentscount(3)', null],
  ])('%s', (source, value) => {
    expect(evaluate(source)).toEqual({ value });
  });

  it('keeps unavailable cars in the standings and returns null when no player or split exists', () => {
    expect(
      evaluate(
        'getopponentleaderboardposition_aheadbehind(-1)',
        field.map((car, index) => ({ ...car, available: index !== 1, relativeGapToPlayer: 99 })),
      ),
    ).toEqual({ value: int(2) });
    expect(evaluate('getplayerleaderboardposition()', [alpha])).toEqual({ value: null });
    expect(
      evaluate('getopponentleaderboardposition_aheadbehind_playerclassonly(1)', [alpha]),
    ).toEqual({ value: null });
    expect(evaluate('getbestsplitleaderboardposition(2)', [])).toEqual({ value: null });
    expect(evaluate('lastlapgetsectortime(2, false)', [alpha])).toEqual({ value: null });
  });

  it.each([
    [-1, 0, null, int(2), int(3)],
    [1, 5, null, int(5), int(3)],
  ] as const)(
    'does not wrap at the end of the field or the player class (offset %s)',
    (emptySide, playerIndex, empty, oppositeOverall, oppositeClass) => {
      const cars = field.map((car, index) => ({
        ...car,
        isPlayer: index === playerIndex,
        relativeGapToPlayer: index - playerIndex,
      }));
      expect(
        evaluate(`getopponentleaderboardposition_aheadbehind(${String(emptySide)})`, cars),
      ).toEqual({ value: empty });
      expect(
        evaluate(
          `getopponentleaderboardposition_aheadbehind_playerclassonly(${String(emptySide)})`,
          cars,
        ),
      ).toEqual({ value: empty });
      expect(
        evaluate(`getopponentleaderboardposition_aheadbehind(${String(-emptySide)})`, cars),
      ).toEqual({ value: oppositeOverall });
      expect(
        evaluate(
          `getopponentleaderboardposition_aheadbehind_playerclassonly(${String(-emptySide)})`,
          cars,
        ),
      ).toEqual({ value: oppositeClass });
    },
  );

  it('keeps the first row when times tie', () => {
    expect(evaluate('getbestsplitleaderboardposition(1)', [alpha, { ...beta }])).toEqual({
      value: int(1),
    });
  });

  it('fails without a timed lap, including if only other classes have times', () => {
    const cars = field.map((car) => ({
      ...car,
      bestLapTime: car.className === 'GT3' ? null : car.bestLapTime,
    }));
    expect(evaluate('getbestlapopponentleaderboardposition(0)', [])).toEqual({
      error: {
        position: 0,
        reason: 'getbestlapopponentleaderboardposition: no best lap available',
      },
    });
    expect(evaluate('getbestlapopponentleaderboardposition_playerclassonly(0)', cars)).toEqual({
      error: {
        position: 0,
        reason: 'getbestlapopponentleaderboardposition_playerclassonly: no best lap available',
      },
    });
  });
});

it.each([
  [
    'driverghost(unknown())',
    'Unknown driver field: driverghost. Find the driver functions in the Reference tab.',
  ],
  [
    'driversectorghost(1, 2, false)',
    'Unknown driver field: driversectorghost. Find the driver functions in the Reference tab.',
  ],
  ["drivername('bad')", 'drivername position must convert to Int32'],
  ["driversectorbest(1, 'bad', false)", 'driversectorbest sector must convert to Int32'],
  ["driversectorbest(1, 2, 'bad')", 'driversectorbest includePrevious must convert to Boolean'],
  ['drivergamespecificdata(1, 2)', 'drivergamespecificdata key must be text'],
  [
    'getbestlapopponentleaderboardposition_playerclassonly()',
    'getbestlapopponentleaderboardposition_playerclassonly takes 1 argument, not 0. Add 1.',
  ],
])('reports useful failures for %s', (source, reason) => {
  expect(evaluate(source)).toEqual({ error: { position: 0, reason } });
});

it('provides a fresh default multiclass field with a player and usable timings', () => {
  const cars = createDefaultLeaderboardField();
  expect(evaluate('getplayerleaderboardposition()', cars)).toEqual({ value: int(4) });
  expect(evaluate('getleaderboardcarclasscount()', cars)).toEqual({ value: int(2) });
  expect(evaluate('driverbestlap(getplayerleaderboardposition())', cars)).toEqual({
    value: span(1_039_000_000n),
  });
  const first = cars[0];
  if (!first) throw new Error('Empty default field');
  first.name = 'Edited';
  expect(evaluate('drivername(1)', createDefaultLeaderboardField())).toEqual({
    value: 'Maya Reed',
  });
});
