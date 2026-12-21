import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { revisionEndurance } from '../../scripts/fixture/fixture-dashboards';
import { createDefaultLeaderboardField } from '../formula/leaderboard-field';
import { double, int32, type FormulaValue } from '../formula/values';
import type { Item } from '../model/dashboard';
import { readSimhubdash } from '../model/dashboard-files';
import { parseDashboardFiles } from '../model/parse-package';
import { computeScreen, type BindingProblem } from './compute-screen';
import { createLiveState } from './live-state';

function revisionEnduranceMain() {
  const simhubdash = revisionEndurance.find((dashboard) => dashboard.kind === 'simhubdash');
  if (!simhubdash) throw new Error('Revision Endurance.simhubdash is not listed');
  const read = readSimhubdash(new Uint8Array(readFileSync(simhubdash.path)));
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage.main;
}

function collectTexts(items: readonly Item[], texts: Map<string, unknown>): void {
  for (const item of items) {
    if (item.kind === 'TextItem') texts.set(item.props.Name ?? '', item.props.Text);
    if (item.kind === 'Layer' || item.kind === 'GroupItem') {
      collectTexts(item.props.Childrens ?? [], texts);
    }
  }
}

const inputs = new Map<string, FormulaValue>([
  ['DataCorePlugin.GameData.SpeedKmh', double(187.6)],
  ['DataCorePlugin.GameData.Gear', '4'],
  ['DataCorePlugin.GameData.Position', int32(3)],
  ['DataCorePlugin.GameData.Fuel', double(42.4)],
]);

it('computes Revision Endurance with a few inputs, reporting what the missing ones break', () => {
  const main = revisionEnduranceMain();
  const state = createLiveState();
  const problems: BindingProblem[] = [];
  const texts = new Map<string, unknown>();
  for (const nowMs of [0, 16]) {
    for (const screen of main.dashboard.Screens ?? []) {
      const result = computeScreen(
        main,
        screen,
        { inputs, field: createDefaultLeaderboardField(), hardware: new Map() },
        { nowMs, random: () => 0.5 },
        state,
      );
      problems.push(...result.problems);
      collectTexts(result.screen.Items ?? [], texts);
    }
  }
  const main0 = (item: string, property: string, reason: string): BindingProblem => ({
    file: 'Revision Endurance.djson',
    screen: 'Main',
    item,
    property,
    reason,
  });
  expect(texts.get('speed')).toBe('188');
  expect(texts.get('fuel remaining')).toBe('42');
  expect(problems).toContainEqual(
    main0('TextItem "end lap"', 'Visible', 'formula error at 0: Null operand in comparison'),
  );
  expect(problems).toContainEqual(
    main0('GradientItem "stint"', 'Width', 'formula error at 7: Null operand for *'),
  );
  expect(problems).toContainEqual(
    main0('EllipseItem "pit lap marker"', 'Left', 'formula error at 7: Null operand for /'),
  );
  expect(problems.every((problem) => problem.reason.startsWith('formula error at '))).toBe(true);
  expect(problems.every((problem) => /Null operand/.test(problem.reason))).toBe(true);
});
