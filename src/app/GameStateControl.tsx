import { Group, SegmentedControl, Switch } from '@mantine/core';
import type { GameState } from '../live/screen-choice';

interface Props {
  gameState: GameState;
  onGameStateChange: (gameState: GameState) => void;
  /** Whether the shown screen follows the automatic choice. */
  auto: boolean;
  onAutoChange: (auto: boolean) => void;
}

const GAME_STATES: { value: GameState; label: string }[] = [
  { value: 'driving', label: 'Driving' },
  { value: 'inPits', label: 'In pits' },
  { value: 'idle', label: 'Idle' },
];

function isGameState(value: string): value is GameState {
  return GAME_STATES.some((state) => state.value === value);
}

/** The game state the dashboard is shown in, and whether the screen is chosen automatically. */
export function GameStateControl({ gameState, onGameStateChange, auto, onAutoChange }: Props) {
  return (
    <Group gap="sm" wrap="nowrap" role="group" aria-label="Game state">
      <SegmentedControl
        size="xs"
        data={GAME_STATES}
        value={gameState}
        onChange={(value) => {
          if (isGameState(value)) onGameStateChange(value);
        }}
      />
      <Switch
        size="xs"
        label="Auto screen choice"
        checked={auto}
        onChange={(event) => {
          onAutoChange(event.currentTarget.checked);
        }}
      />
    </Group>
  );
}
