import type { FormulaValue } from './values';

export interface LeaderboardSectors {
  currentLap: readonly (bigint | null)[];
  lastLap: readonly (bigint | null)[];
  best: readonly (bigint | null)[];
  bestLap: readonly (bigint | null)[];
}

export interface LeaderboardCar {
  position: number;
  classPosition: number;
  name: string | null;
  shortName: string | null;
  id: string | null;
  teamName: string | null;
  carName: string | null;
  carNumber: string | null;
  className: string | null;
  classColor: string | null;
  classTextColor: string | null;
  licence: string | null;
  category: string | null;
  iRating: number | null;
  frontTyreCompound: string | null;
  positionGain: number | null;
  classPositionGain: number | null;
  currentLap: number | null;
  currentLapHighPrecision: number | null;
  currentSector: number | null;
  trackPositionPercent: number | null;
  bestLapTime: bigint | null;
  lastLapTime: bigint | null;
  currentLapTime: bigint | null;
  deltaToPlayer: number | null;
  deltaToBest: number | null;
  gapToLeader: number | null;
  gapToPlayer: number | null;
  gapToClassLeader: number | null;
  relativeGapToPlayer: number | null;
  relativeDistanceToPlayer: number | null;
  lapsToLeader: number | null;
  lapsToClassLeader: number | null;
  lapsSincePitOut: number | null;
  pitCount: number | null;
  lastPitDuration: bigint | null;
  isPlayer: boolean;
  available: boolean;
  inPit: boolean | null;
  inPitLane: boolean | null;
  inGarage: boolean | null;
  sectors: LeaderboardSectors;
  gameSpecificData: ReadonlyMap<string, FormulaValue>;
}

export function createDefaultLeaderboardField(): LeaderboardCar[] {
  return ['Maya Reed', 'Leon Park', 'Eva Stone', 'Alex Cruz', 'Sam Bell', 'Nora Fox'].map(
    (name, index): LeaderboardCar => {
      const prototype = index % 2 === 0;
      const best = (prototype ? 290_000_000n : 340_000_000n) + BigInt(index) * 1_000_000n;
      const trackPositionPercent = 0.65 - index * 0.04;
      return {
        position: index + 1,
        classPosition: Math.floor(index / 2) + 1,
        name,
        shortName: name.replace(/^(\w)\w+ /u, '$1. '),
        id: `test-${String(index + 1)}`,
        teamName: prototype ? 'Apex Racing' : 'Northstar Motorsport',
        carName: prototype ? 'Oreca 07' : 'BMW M4 GT3',
        carNumber: String(index + 21),
        className: prototype ? 'LMP2' : 'GT3',
        classColor: prototype ? '#315EAD' : '#F4CB49',
        classTextColor: prototype ? '#FFFFFF' : '#000000',
        licence: null,
        category: null,
        iRating: null,
        frontTyreCompound: 'Dry',
        positionGain: 0,
        classPositionGain: 0,
        currentLap: 8,
        currentLapHighPrecision: 7 + trackPositionPercent,
        currentSector: 2,
        trackPositionPercent,
        bestLapTime: best * 3n + 10_000_000n,
        lastLapTime: best * 3n + 15_000_000n,
        currentLapTime: best + BigInt(12 - index) * 10_000_000n,
        deltaToPlayer: (Number(best - 343_000_000n) * 3) / 10_000_000,
        deltaToBest: 0.5,
        gapToLeader: index === 0 ? null : index * 2.4,
        gapToPlayer: (index - 3) * 2.4,
        gapToClassLeader: index < 2 ? null : (index - (index % 2)) * 2.4,
        relativeGapToPlayer: (index - 3) * 2.4,
        relativeDistanceToPlayer: (index - 3) * 160,
        lapsToLeader: index === 0 ? null : 0,
        lapsToClassLeader: 0,
        lapsSincePitOut: 2 + trackPositionPercent,
        pitCount: 1,
        lastPitDuration: 185_000_000n,
        isPlayer: index === 3,
        available: true,
        inPit: false,
        inPitLane: false,
        inGarage: false,
        sectors: {
          currentLap: [best + 4_000_000n, null, null],
          lastLap: [best + 4_000_000n, best + 5_000_000n, best + 6_000_000n],
          best: [best, best + 1_000_000n, best + 2_000_000n],
          bestLap: [best + 2_000_000n, best + 3_000_000n, best + 5_000_000n],
        },
        gameSpecificData: new Map(),
      };
    },
  );
}
