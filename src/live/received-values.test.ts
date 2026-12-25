// What the values a widget is passed do to the live state while the user edits them, and what
// renaming, deleting and duplicating its file does.
import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { int32 } from '../formula/values';
import { ITEM_ID, type DashboardPackage, type WidgetItem } from '../model/dashboard';
import { updateItem } from '../model/edit-dashboard';
import { deleteWidget, duplicateWidget, renameWidget } from '../model/edit-widgets';
import { readDashboardFolder } from '../model/dashboard-files';
import { parseDashboardFiles } from '../model/parse-package';
import { withoutPassedName, withPassedValue } from '../model/received-values';
import { screenIdentity } from '../model/screen-identity';
import { computeDashboardFrame } from './compute-frame';
import type { ItemLocation } from './item-inspection';
import { createLiveState } from './live-state';
import { passedState, widgetValue } from './received-values';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const widget = (Name: string, passed: Record<string, string>) => ({
  $type: `${MODELS}.WidgetItem, SimHub.Plugins`,
  Name,
  FileName: 'Dial.djson',
  Variables: {
    DashboardVariables: Object.entries(passed).map(([VariableName, Expression]) => ({
      VariableName,
      ValueExpression: { Expression },
    })),
  },
});

function open(...items: object[]): DashboardPackage {
  const files = {
    'Dash.djson': { Screens: [{ Name: 'Main', InGameScreen: true, Items: items }] },
    'Dash.djson.metadata': {},
    'Dial.djson': {
      Variables: {
        DashboardVariables: [
          {
            VariableName: 'Value',
            EvaluateOnlyOnce: true,
            OverrideWithParentDashboardVariableWhenAvailable: true,
            ValueExpression: { Expression: '7' },
          },
          {
            VariableName: 'Count',
            ValueExpression: { Expression: 'isnull([variable.Count], 0) + 1' },
          },
        ],
      },
      Screens: [{ Name: 'D', InGameScreen: true, Items: [] }],
    },
  };
  const read = readDashboardFolder(
    Object.entries(files).map(([path, content]) => ({
      path: `Dash/${path}`,
      bytes: strToU8(JSON.stringify(content)),
    })),
  );
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage;
}

function itemAt({ main }: DashboardPackage, index: number): WidgetItem {
  const item = main.dashboard.Screens?.[0]?.Items?.[index];
  if (item?.kind !== 'WidgetItem') throw new Error('Not a widget');
  return item;
}

/** Plays frames of whatever version of the dashboard it is given, on one live state. */
function player() {
  const state = createLiveState();
  let nowMs = 0;
  const locate = (pkg: DashboardPackage, index: number): ItemLocation => {
    const screen = pkg.main.dashboard.Screens?.[0];
    return {
      fileName: pkg.main.fileName,
      screenIndex: 0,
      screen: screenIdentity(screen, 0),
      path: String(index),
      ids: [screen?.Items?.[index]?.[ITEM_ID]],
    };
  };
  return {
    play: (pkg: DashboardPackage) => {
      nowMs += 100;
      computeDashboardFrame(
        pkg.main,
        pkg.widgets,
        'driving',
        null,
        { inputs: new Map(), field: [], hardware: new Map() },
        { nowMs, random: () => 0 },
        state,
      );
    },
    /** What the widget at `index` has for `Value` and `Count`. */
    has: (pkg: DashboardPackage, index: number) => {
      const file = pkg.widgets.find((one) => one.fileName === itemAt(pkg, index).props.FileName);
      if (file === undefined) return null;
      const location = locate(pkg, index);
      return [0, 1].map((at) => widgetValue(state, location, file, at)?.value);
    },
    passed: (pkg: DashboardPackage, index: number, name: string) =>
      passedState(state, locate(pkg, index), itemAt(pkg, index), name),
  };
}
const edit = (pkg: DashboardPackage, change: (item: WidgetItem) => WidgetItem) =>
  updateItem(pkg, 'Dash.djson', 0, '0', (item) =>
    item.kind === 'WidgetItem' ? change(item) : item,
  );

describe('the live values of a widget item', () => {
  it('are the passed ones, each copy its own, and the widget’s own once taken away', () => {
    const start = open(widget('a', { VALUE: '1' }), widget('b', { Value: '2' }));
    const { play, has, passed } = player();
    play(start);
    expect(has(start, 0)).toEqual([int32(1), int32(1)]);
    expect(has(start, 1)).toEqual([int32(2), int32(1)]);
    expect(passed(start, 0, 'value')?.value).toEqual(int32(1));

    const changed = edit(start, (item) => withPassedValue(item, 'Value', '5'));
    play(changed);
    expect(has(changed, 0)).toEqual([int32(5), int32(2)]);

    const own = edit(changed, (item) => withoutPassedName(item, 'Value'));
    play(own);
    expect(has(own, 0)).toEqual([int32(7), int32(3)]);
    expect(passed(own, 0, 'Value')).toBeUndefined();

    play(start);
    expect(has(start, 0)).toEqual([int32(1), int32(4)]);

    // Computed once before, and again now that the passed value is gone.
    play(own);
    expect(has(own, 0)?.[0]).toEqual(int32(7));
  });

  it('keep the last value of a formula that fails, and say what failed', () => {
    const start = open(widget('a', { Value: '3' }));
    const { play, has, passed } = player();
    play(start);
    const broken = edit(start, (item) => withPassedValue(item, 'Value', '3 +'));
    play(broken);
    expect(has(broken, 0)?.[0]).toEqual(int32(3));
    const failed = passed(broken, 0, 'Value');
    expect(failed).toMatchObject({ failed: true, value: int32(3) });
    expect(failed?.failure?.source).toBe('3 +');
    expect(failed?.problems).not.toEqual([]);
    play(start);
    expect(passed(start, 0, 'Value')).toMatchObject({ failed: false, problems: [] });
  });

  it('go on through a rename and its undo', () => {
    const start = open(widget('a', { Value: '1' }));
    const { play, has } = player();
    play(start);
    const renamed = renameWidget(start, 'Dial.djson', 'Other').dashboardPackage;
    play(renamed);
    expect(has(renamed, 0)).toEqual([int32(1), int32(2)]);
    play(start);
    expect(has(start, 0)).toEqual([int32(1), int32(3)]);
  });

  it('go on after a deleted widget is back, and are not those of its copy', () => {
    const start = open(widget('a', { Value: '1' }));
    const { play, has } = player();
    play(start);
    play(deleteWidget(start, 'Dial.djson'));
    play(start);
    expect(has(start, 0)).toEqual([int32(1), int32(2)]);

    const { dashboardPackage, fileName } = duplicateWidget(start, 'Dial.djson');
    const other = edit(dashboardPackage, (item) => ({
      ...item,
      props: { ...item.props, FileName: fileName },
    }));
    play(other);
    expect(has(other, 0)).toEqual([int32(1), int32(1)]);
  });
});
