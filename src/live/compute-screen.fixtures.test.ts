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

function revisionEndurancePackage() {
  const simhubdash = revisionEndurance.find((dashboard) => dashboard.kind === 'simhubdash');
  if (!simhubdash) throw new Error('Revision Endurance.simhubdash is not listed');
  const read = readSimhubdash(new Uint8Array(readFileSync(simhubdash.path)));
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage;
}

function revisionEnduranceMain() {
  return revisionEndurancePackage().main;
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
        [],
        { inputs, field: createDefaultLeaderboardField(), hardware: new Map() },
        { nowMs, random: () => 0.5 },
        state,
        'driving',
      );
      problems.push(...result.problems);
      collectTexts(result.screen.Items ?? [], texts);
    }
  }
  const main0 = (item: string, property: string, reason: string, position: number): unknown =>
    expect.objectContaining({
      file: 'Revision Endurance.djson',
      screen: 'Main',
      item,
      property,
      reason,
      position,
    } satisfies BindingProblem);
  expect(texts.get('speed')).toBe('188');
  expect(texts.get('fuel remaining')).toBe('42');
  expect(problems).toContainEqual(
    main0(
      'TextItem "end lap"',
      'Visible',
      'formula error: Null operand in comparison: a value is empty. Give it a default with isnull().',
      0,
    ),
  );
  expect(problems).toContainEqual(
    main0(
      'GradientItem "stint"',
      'Width',
      'formula error: Null operand for *: a value is empty. Give it a default with isnull().',
      7,
    ),
  );
  expect(problems).toContainEqual(
    main0(
      'EllipseItem "pit lap marker"',
      'Left',
      'formula error: Null operand for /: a value is empty. Give it a default with isnull().',
      7,
    ),
  );
  expect(problems.every((problem) => problem.reason.startsWith('formula error: '))).toBe(true);
  expect(problems.every((problem) => /Null operand/.test(problem.reason))).toBe(true);
});

it('computes Revision Endurance’s EstimatedRemainingLaps from the laps or the time left', () => {
  const main = revisionEnduranceMain();
  const screen = main.dashboard.Screens?.find((candidate) => candidate.Name === 'Main');
  if (!screen) throw new Error('Revision Endurance has no Main screen');
  const seconds = (value: number): FormulaValue => ({
    kind: 'timespan',
    ticks: BigInt(value) * 10_000_000n,
  });
  const compute = (values: [string, FormulaValue][]) => {
    const result = computeScreen(
      main,
      screen,
      [],
      {
        inputs: new Map(values.map(([name, value]) => [`DataCorePlugin.GameData.${name}`, value])),
        field: createDefaultLeaderboardField(),
        hardware: new Map(),
      },
      { nowMs: 0, random: () => 0.5 },
      createLiveState(),
      'driving',
    );
    const texts = new Map<string, unknown>();
    collectTexts(result.screen.Items ?? [], texts);
    return { result, texts };
  };

  const byLaps = compute([
    ['TotalLaps', int32(20)],
    ['CurrentLap', int32(5)],
  ]);
  expect(byLaps.result.variables.values.get('EstimatedRemainingLaps')).toEqual(int32(15));
  expect(byLaps.result.variables.problems).toEqual([]);
  expect(byLaps.texts.get('end lap')).toBe('20');

  // The leader's last lap in the default field is 88.5 s: 885 s / 88.5 s + 1.
  const byTime = compute([
    ['TotalLaps', int32(0)],
    ['SessionTimeLeft', seconds(885)],
  ]);
  expect(byTime.result.variables.values.get('EstimatedRemainingLaps')).toEqual(double(11));
  // `end lap` reads it: floor(the leader's 7.65 laps + 11).
  expect(byTime.texts.get('end lap')).toBe('18');
});

it('gives Revision Endurance’s widgets the values their WidgetItems pass', () => {
  const { main, widgets } = revisionEndurancePackage();
  const screen = main.dashboard.Screens?.find((candidate) => candidate.Name === 'Main');
  if (!screen) throw new Error('Revision Endurance has no Main screen');
  const result = computeScreen(
    main,
    screen,
    widgets,
    {
      inputs: new Map<string, FormulaValue>([
        ['DataCorePlugin.GameData.Position', int32(3)],
        ['DataCorePlugin.GameData.TCLevel', int32(4)],
        ['DataCorePlugin.GameData.ABSLevel', int32(7)],
      ]),
      field: createDefaultLeaderboardField(),
      hardware: new Map(),
    },
    { nowMs: 0, random: () => 0.5 },
    createLiveState(),
    'driving',
  );
  const widgetTexts = (path: string) => {
    const texts = new Map<string, unknown>();
    collectTexts(result.widgets.get(path)?.screen.Items ?? [], texts);
    return texts;
  };
  // Setting.djson declares Value 9 and Label 'label'; TC and ABS pass their own.
  expect(widgetTexts('1').get('value')).toBe('4');
  expect(widgetTexts('1').get('label')).toBe('TC');
  expect(widgetTexts('2').get('value')).toBe('7');
  expect(widgetTexts('2').get('label')).toBe('ABS');
  // The Timing Row instances pass Position 5, 4, 2 and driverclassposition(1): four drivers.
  const names = ['4.2', '4.3', '4.4', '4.5'].map((path) => widgetTexts(path).get('name'));
  expect(names).toEqual(['S. BELL', 'A. CRUZ', 'L. PARK', 'M. REED']);
});
