import { useLayoutEffect, useRef } from 'react';
import type { DashboardPackage } from '../model/dashboard';
import { watchGame, type GameScreen, type Watched } from './watch-game';

/**
 * Calls `onChange` when the screen SimHub would show becomes another one by itself:
 * docs/decisions/0041-live-mode-follows-the-game.md. `source` is the version of the dashboard
 * `game` was computed from, and `hold` what keeps the canvas as it is meanwhile.
 */
export function useFollowGame(
  game: GameScreen | null,
  source: DashboardPackage | null,
  hold: 'drag' | 'typing' | 'static' | null,
  onChange: () => void,
) {
  const watched = useRef<Watched | null>(null);
  const canvas = game?.canvas;
  const screen = game?.screen;
  useLayoutEffect(() => {
    if (canvas === undefined || screen === undefined || source === null) return;
    const next = watchGame(watched.current, { canvas, screen, version: source }, hold);
    watched.current = next.watched;
    if (next.changed) onChange();
  }, [canvas, screen, source, hold, onChange]);
}
