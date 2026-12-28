import { describe, expect, it } from 'vitest';
import type { DashboardPackage } from '../model/dashboard';
import { watchGame, type Watched } from './watch-game';

const version = (): DashboardPackage => ({
  folderName: 'Main',
  main: { fileName: 'Main.djson', dashboard: {}, metadata: null, images: null },
  widgets: [],
  fonts: [],
  otherFiles: [],
});
const first = version();
const second = version();

type Step = [screen: string, hold?: 'drag' | 'typing' | 'static', version?: DashboardPackage];

/** The steps at which the game changed screen, after starting on "race". */
function changes(...steps: Step[]): number[] {
  let watched: Watched | null = null;
  const found: number[] = [];
  for (const [index, [screen, hold, from = first]] of [
    ['race'] satisfies Step,
    ...steps,
  ].entries()) {
    const next = watchGame(watched, { canvas: '', screen, version: from }, hold ?? null);
    watched = next.watched;
    if (next.changed) found.push(index);
  }
  return found;
}

describe('watchGame', () => {
  it('reports each change of screen once, and none at the start', () => {
    expect(changes(['race'], ['pits'], ['pits'], ['race'])).toEqual([2, 4]);
  });

  it('holds a change back until the drag ends or the field is left', () => {
    expect(changes(['pits', 'drag'], ['pits', 'drag'], ['pits'])).toEqual([3]);
    expect(changes(['pits', 'typing'], ['pits'])).toEqual([2]);
    // Gone again before the end.
    expect(changes(['pits', 'drag'], ['race', 'drag'], ['race'])).toEqual([]);
  });

  it('does not take an edit for the game', () => {
    expect(changes(['pits', undefined, second])).toEqual([]);
    expect(changes(['pits', 'typing', second], ['pits', undefined, second])).toEqual([]);
    // Nor what the edit left, when the game moves on from there.
    expect(changes(['pits', undefined, second], ['race', undefined, second])).toEqual([2]);
  });

  it('keeps a change of the game through edits that leave its screen', () => {
    expect(
      changes(['pits', 'typing'], ['pits', 'typing', second], ['pits', undefined, second]),
    ).toEqual([3]);
  });

  it('takes a change during a drag for the game, whatever the drag edits', () => {
    expect(changes(['pits', 'drag', second], ['pits', undefined, second])).toEqual([2]);
  });

  it('forgets what changed in static mode', () => {
    expect(changes(['pits', 'static'], ['pits'])).toEqual([]);
  });

  it('starts again on another canvas', () => {
    const started = watchGame(null, { canvas: '', screen: 'race', version: first }, null);
    const other = { canvas: '3', screen: 'open', version: first };
    expect(watchGame(started.watched, other, null).changed).toBe(false);
  });
});
