import { describe, expect, it } from 'vitest';
import { computeScreen, type LiveScreen } from '../live/compute-screen';
import { createLiveState, type LiveState } from '../live/live-state';
import type { DashboardPackage, Item } from '../model/dashboard';
import { insertItems, moveItems, type ItemPlace } from '../model/edit-structure';
import { inspectItem } from './item-inspection';
import { problemItemPath } from './problem-item';
import { inspectedItem } from './use-item-inspection';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const FILE = 'Test.djson';

const text = (Expression: string, props = {}): Item => ({
  kind: 'TextItem',
  props: {
    $type: `${MODELS}.TextItem, SimHub.Plugins`,
    Bindings: { Text: { kind: 'Formula', props: { Mode: 2, Formula: { Expression } } } },
    ...props,
  },
});
const layer = (Childrens: Item[], props = {}): Item => ({
  kind: 'Layer',
  props: { $type: `${MODELS}.Layer, SimHub.Plugins`, Childrens, ...props },
});
const place = (container: string, index: number): ItemPlace => ({
  fileName: FILE,
  screenIndex: 0,
  container,
  index,
});

const empty: DashboardPackage = {
  folderName: 'Test',
  main: {
    fileName: FILE,
    dashboard: { Screens: [{ Items: [] }] },
    metadata: null,
    images: null,
  },
  widgets: [],
  fonts: [],
  otherFiles: [],
};
const open = (...items: Item[]) => insertItems(empty, place('', 0), items);
const itemsOf = ({ main }: DashboardPackage) => main.dashboard.Screens?.[0]?.Items ?? [];

function play({ main }: DashboardPackage, state: LiveState, nowMs: number): LiveScreen {
  const screen = main.dashboard.Screens?.[0];
  if (screen === undefined) throw new Error('The test dashboard has no screen');
  const testValues = { inputs: new Map(), field: [], hardware: new Map() };
  return computeScreen(main, screen, [], testValues, { nowMs, random: () => 0 }, state, 'driving');
}

function inspect(dashboardPackage: DashboardPackage, path: string, state: LiveState) {
  const inspected = inspectedItem(FILE, 0, '0', path, itemsOf(dashboardPackage));
  if (inspected === null) throw new Error('The test inspects an item that is not there');
  const inspection = inspectItem(state, inspected.location, inspected.item, ['Text']);
  return { key: inspected.key, result: inspection.results[0]?.result, refresh: inspection.refresh };
}

describe('the inspected item after a change of structure', () => {
  const HOLD = { MinimumRefreshIntervalMS: 500 };
  const before = open(text('1'), layer([text('2')], HOLD), text('3'));

  it('shows the results of the same item, before the next frame too', () => {
    const state = createLiveState();
    play(before, state, 0);
    play(before, state, 100);
    const first = inspect(before, '1.0', state);
    expect(first.result).toBe('2');
    expect(first.refresh).toContain('containing');

    const after = insertItems(before, place('', 0), [text('4')]);
    expect(inspect(after, '2.0', state)).toEqual(first);
    expect(inspect(after, '1', state).key).toBe(inspect(before, '0', state).key);
    // The new item takes nothing from the one that was at its place.
    expect(inspect(after, '0', state).result).toBeUndefined();
    expect(inspect(after, '0', state).key).not.toBe(inspect(before, '0', state).key);

    const out = moveItems(before, FILE, 0, ['1.0'], place('', 0));
    expect(inspect(out, '0', state)).toEqual({
      key: first.key,
      result: '2',
      refresh: 'No refresh limit.',
    });
  });
});

describe('the item of a problem after a change of structure', () => {
  const before = open(text('1 +'), text('[variable.no]'), layer([text('nope()')]));

  it('is the very item, not another one of the same name', () => {
    const { problems } = play(before, createLiveState(), 0);
    const paths = (dashboardPackage: DashboardPackage) =>
      problems.map((problem) => problemItemPath(itemsOf(dashboardPackage), problem));
    expect(paths(before)).toEqual(['0', '1', '2.0']);
    const after = insertItems(before, place('', 0), [text('2 +')]);
    expect(paths(after)).toEqual(['1', '2', '3.0']);
    expect(paths(moveItems(before, FILE, 0, ['0'], place('2', 1)))).toEqual(['1.1', '0', '1.0']);
  });

  it('is named by its problem once, as before', () => {
    const { problems } = play(open(text('1 +'), text('1 +')), createLiveState(), 0);
    expect(problems).toHaveLength(1);
  });
});
