import { createDefaultLeaderboardField, type LeaderboardCar } from '../formula/leaderboard-field';
import type { GameState } from '../live/screen-choice';
import { NO_SET_VALUES, type SetValues } from './test-values';

/** Everything the user set to test a dashboard with. It is saved with the dashboard. */
export interface TestState {
  readonly setValues: SetValues;
  readonly field: readonly LeaderboardCar[];
  readonly setHardware: SetValues;
  readonly gameState: GameState;
}

export function newTestState(): TestState {
  return {
    setValues: NO_SET_VALUES,
    field: createDefaultLeaderboardField(),
    setHardware: NO_SET_VALUES,
    gameState: 'driving',
  };
}
