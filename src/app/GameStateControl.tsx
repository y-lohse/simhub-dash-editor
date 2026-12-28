import { Group, SegmentedControl, Tooltip } from '@mantine/core';
import type { GameState } from '../live/screen-choice';

interface Props {
  gameState: GameState;
  onGameStateChange: (gameState: GameState) => void;
  /** A state was clicked or chosen by key, also the one already chosen. */
  onPick: () => void;
  /** In static mode, where the shown screen does not change by itself. */
  disabled: boolean;
}

const GAME_STATES: { value: GameState; label: string }[] = [
  { value: 'driving', label: 'Driving' },
  { value: 'inPits', label: 'In pits' },
  { value: 'idle', label: 'Idle' },
];

function isGameState(value: string): value is GameState {
  return GAME_STATES.some((state) => state.value === value);
}

/** The game state the dashboard is shown in. */
export function GameStateControl({ gameState, onGameStateChange, onPick, disabled }: Props) {
  return (
    <Tooltip
      label="Static mode keeps this screen: switch to Live to use these"
      disabled={!disabled}
    >
      <Group gap="sm" wrap="nowrap" role="group" aria-label="Game state">
        <SegmentedControl
          size="xs"
          data={GAME_STATES}
          value={gameState}
          disabled={disabled}
          onChange={(value) => {
            if (isGameState(value)) onGameStateChange(value);
          }}
          // The chosen one reports no change. Its label's click reaches the radio too.
          onClick={({ target }) => {
            if (target instanceof HTMLInputElement) onPick();
          }}
          // Nor does Space click a radio that is already checked.
          onKeyDown={({ key, target }) => {
            if ((key === ' ' || key === 'Enter') && target instanceof HTMLInputElement) onPick();
          }}
        />
      </Group>
    </Tooltip>
  );
}
