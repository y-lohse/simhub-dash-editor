import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { revisionEndurance } from '../../scripts/fixture/fixture-dashboards';
import { readSimhubdash } from '../model/dashboard-files';
import { parseDashboardFiles } from '../model/parse-package';
import { computeDashboardFrame } from './compute-frame';
import { createLiveState } from './live-state';
import type { GameState } from './screen-choice';

function revisionEndurancePackage() {
  const simhubdash = revisionEndurance.find((dashboard) => dashboard.kind === 'simhubdash');
  if (!simhubdash) throw new Error('Revision Endurance.simhubdash is not listed');
  const read = readSimhubdash(new Uint8Array(readFileSync(simhubdash.path)));
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage;
}

it('shows Revision Endurance’s Main while driving or in the pits and Garage while idle', () => {
  const { main, widgets } = revisionEndurancePackage();
  const state = createLiveState();
  const testValues = { inputs: new Map(), field: [], hardware: new Map() };
  const gameStates: GameState[] = ['driving', 'idle', 'inPits', 'idle', 'driving'];
  const shown = gameStates.map((gameState, frame) => {
    const { shown: pick, choice } = computeDashboardFrame(
      main,
      widgets,
      gameState,
      null,
      testValues,
      { nowMs: frame * 16, random: () => 0.5 },
      state,
    );
    expect(choice.problems).toEqual([]);
    return pick === null ? undefined : main.dashboard.Screens?.[pick.screenIndex]?.Name;
  });
  expect(shown).toEqual(['Main', 'Garage', 'Main', 'Garage', 'Main']);
});
