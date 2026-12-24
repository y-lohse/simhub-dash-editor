// What the live state keeps with its item when items are added, removed and moved between two frames.
import { describe, expect, it } from 'vitest';
import { int32, type FormulaValue } from '../formula/values';
import { itemAtPath } from '../model/containers';
import type { Binding, DashboardFile, DashboardPackage, Item } from '../model/dashboard';
import { renameItem, updateItem } from '../model/edit-dashboard';
import { insertItems, moveItems, removeItems } from '../model/edit-structure';
import { asNewItem } from '../model/item-identity';
import { computeDashboardFrame, type DashboardFrame } from './compute-frame';
import { createLiveState } from './live-state';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const HOLD = { MinimumRefreshIntervalMS: 10_000 };
/** The milliseconds since the binding first computed. */
const COUNTING = 'loopingtimer(1000000)';
const CHANGED = 'changed(1000, [Rpms])';

const formula = (Expression: string): Binding => ({
  kind: 'Formula',
  props: { Mode: 2, Formula: { Expression } },
});

const showing = (expression: string, props = {}): Item => ({
  kind: 'TextItem',
  props: {
    $type: `${MODELS}.TextItem, SimHub.Plugins`,
    Text: 'written',
    Bindings: { Text: formula(expression) },
    ...props,
  },
});

const layer = (Childrens: Item[], props = {}): Item => ({
  kind: 'Layer',
  props: { $type: `${MODELS}.Layer, SimHub.Plugins`, Childrens, ...props },
});

const group = (Childrens: Item[], props = {}): Item => ({
  kind: 'GroupItem',
  props: { $type: `${MODELS}.GroupItem, SimHub.Plugins`, Childrens, ...props },
});

const widget = (props = {}): Item => ({
  kind: 'WidgetItem',
  props: { $type: `${MODELS}.WidgetItem, SimHub.Plugins`, FileName: 'Inner.djson', ...props },
});

const file = (fileName: string, screens: Item[][]): DashboardFile => ({
  fileName,
  dashboard: { Screens: screens.map((items) => ({ Items: items.map(asNewItem) })) },
  metadata: null,
  images: null,
});

const dashboard = (main: Item[][], ...inner: Item[][]): DashboardPackage => ({
  folderName: 'Main',
  main: file('Main.djson', main),
  widgets: [file('Inner.djson', inner)],
  fonts: [],
  otherFiles: [],
});

const place = (container: string, index: number, screenIndex = 0, fileName = 'Main.djson') => ({
  fileName,
  screenIndex,
  container,
  index,
});

/** Plays frames of whatever version of the dashboard it is given, on one live state. */
function player() {
  const state = createLiveState();
  return (
    { main, widgets }: DashboardPackage,
    nowMs: number,
    { rpms = int32(0), screenIndex = 0 }: { rpms?: FormulaValue; screenIndex?: number } = {},
  ): DashboardFrame =>
    computeDashboardFrame(
      main,
      widgets,
      'driving',
      { file: main, screenIndex },
      {
        inputs: new Map([['DataCorePlugin.GameData.Rpms', rpms]]),
        field: [],
        hardware: new Map(),
      },
      { nowMs, random: () => 0 },
      state,
    );
}

const propsIn = (items: readonly Item[] | undefined, path: string): Record<string, unknown> => ({
  ...itemAtPath(items ?? [], path)?.props,
});
const textIn = (items: readonly Item[] | undefined, path: string) => propsIn(items, path)['Text'];
const textAt = (frame: DashboardFrame, path: string) => textIn(frame.live?.screen.Items, path);
const textInWidget = (frame: DashboardFrame, instance: string, path: string) =>
  textIn(frame.live?.widgets.get(instance)?.screen.Items, path);
const textInCopy = (frame: DashboardFrame, copy: string, index: number) =>
  textIn(frame.live?.layerCopies.get(copy), String(index));

describe('what an item keeps when items are added, removed and moved', () => {
  // The second item watches [Rpms], the third one counts; both are read after the edit.
  const before = dashboard([
    [
      showing("'first'"),
      showing(CHANGED),
      showing(COUNTING),
      layer([showing("'in layer'")]),
      group([layer([showing("'deep'")])]),
    ],
    [showing("'other screen'")],
  ]);
  const edits: [string, DashboardPackage, [string, string], number][] = [
    [
      'one is inserted before it',
      insertItems(before, place('', 0), [showing(COUNTING)]),
      ['2', '3'],
      0,
    ],
    ['one before it is removed', removeItems(before, 'Main.djson', 0, ['0']), ['0', '1'], 0],
    [
      'it goes into a layer',
      moveItems(before, 'Main.djson', 0, ['1', '2'], place('3', 0)),
      ['1.0', '1.1'],
      0,
    ],
    [
      'it goes into nested containers',
      moveItems(before, 'Main.djson', 0, ['1', '2'], place('4.0', 1)),
      ['2.0.1', '2.0.2'],
      0,
    ],
    [
      'it goes to another screen',
      moveItems(before, 'Main.djson', 0, ['1', '2'], place('', 0, 1)),
      ['0', '1'],
      1,
    ],
    [
      'it goes in front',
      moveItems(before, 'Main.djson', 0, ['1', '2'], place('', 5)),
      ['3', '4'],
      0,
    ],
  ];

  it.each(edits)('goes on counting and watching when %s', (_, after, paths, screenIndex) => {
    const [watching, counting] = paths;
    const play = player();
    play(before, 1000, { rpms: int32(1) });
    play(before, 1200, { rpms: int32(2) });
    const rpms = int32(2);

    const moved = play(after, 1500, { rpms, screenIndex });
    expect(textAt(moved, counting)).toBe('500');
    expect(textAt(moved, watching)).toBe('True');

    const undone = play(before, 1600, { rpms });
    expect(textAt(undone, '2')).toBe('600');
    expect(textAt(undone, '1')).toBe('True');

    const redone = play(after, 1700, { rpms, screenIndex });
    expect(textAt(redone, counting)).toBe('700');
    expect(textAt(redone, watching)).toBe('True');
    // The change at 1200 is over: the memory is the old one, not a new change.
    expect(textAt(play(after, 2300, { rpms, screenIndex }), watching)).toBe('False');
  });

  it('starts a new item afresh, also at the place of another one', () => {
    const play = player();
    const start = dashboard([[showing(COUNTING)]]);
    play(start, 1000);
    const inserted = insertItems(start, place('', 0), [showing(COUNTING)]);
    const frame = play(inserted, 1500);
    expect(textAt(frame, '0')).toBe('0');
    expect(textAt(frame, '1')).toBe('500');
    const replaced = insertItems(removeItems(start, 'Main.djson', 0, ['0']), place('', 0), [
      showing(COUNTING),
    ]);
    expect(textAt(play(replaced, 2000), '0')).toBe('0');
  });

  it('starts a copy of an item afresh, and what the copy holds', () => {
    const play = player();
    const start = dashboard([[layer([showing(COUNTING)])]]);
    play(start, 1000);
    const original = start.main.dashboard.Screens?.[0]?.Items ?? [];
    const frame = play(insertItems(start, place('', 1), original), 1500);
    expect(textAt(frame, '0.0')).toBe('500');
    expect(textAt(frame, '1.0')).toBe('0');
  });

  it('goes on where it stopped with a removed item that undo brings back', () => {
    const play = player();
    const start = dashboard([[showing(COUNTING), showing(CHANGED)]]);
    play(start, 1000, { rpms: int32(1) });
    const removed = removeItems(start, 'Main.djson', 0, ['0', '1']);
    play(removed, 1500, { rpms: int32(2) });
    const back = play(start, 2000, { rpms: int32(2) });
    expect(textAt(back, '0')).toBe('1000');
    // As for an item that was hidden: what changed meanwhile is seen now.
    expect(textAt(back, '1')).toBe('True');
  });

  it('keeps the id through edits of its properties', () => {
    const play = player();
    const start = dashboard([[showing(COUNTING)]]);
    play(start, 1000);
    const renamed = renameItem(start, 'Main.djson', 0, '0', 'renamed');
    expect(textAt(play(insertItems(renamed, place('', 0), [layer([])]), 1500), '1')).toBe('500');
  });

  it('keeps the value of a failing formula and a refresh limit', () => {
    const play = player();
    const start = dashboard([[showing('[Rpms]', HOLD), showing('[Rpms] / 0')]]);
    const failing = showing('[Rpms] * 2', { Left: 1, Bindings: { Left: formula('[Rpms]') } });
    const both = insertItems(start, place('', 2), [failing]);
    play(both, 0, { rpms: int32(5) });
    const after = insertItems(both, place('', 0), [showing("'new'")]);
    const frame = play(after, 100, { rpms: 'not a number' });
    expect(textAt(frame, '1')).toBe('5');
    expect(propsIn(frame.live?.screen.Items, '3')['Left']).toBe(5);
  });

  it('gives back the same computed objects for the items whose place shifts', () => {
    const play = player();
    const start = dashboard([[showing("'a'"), layer([showing("'b'")])]]);
    const first = play(start, 0).live?.screen.Items ?? [];
    const next = play(insertItems(start, place('', 0), [showing("'new'")]), 16);
    expect(next.live?.screen.Items?.[1]).toBe(first[0]);
    expect(next.live?.screen.Items?.[2]).toBe(first[1]);
  });
});

describe('what stays with a widget and with the copies of a layer', () => {
  it('follows an item inside a widget file, in each widget that shows it', () => {
    const play = player();
    const one = dashboard([[widget()]], [showing(COUNTING)]);
    play(one, 1000);
    const two = insertItems(one, place('', 1), [widget()]);
    play(two, 1300);
    const inFront = insertItems(two, place('', 0, 0, 'Inner.djson'), [showing(COUNTING)]);
    const after = moveItems(inFront, 'Inner.djson', 0, ['1'], place('', 0, 0, 'Inner.djson'));
    for (const [version, path] of [
      [inFront, '1'],
      [after, '0'],
      [two, '0'],
    ] as const) {
      const frame = play(version, 1500);
      expect(textInWidget(frame, '0', path)).toBe('500');
      expect(textInWidget(frame, '1', path)).toBe('200');
    }
  });

  it('follows a widget: its timers, its page and the values passed to it', () => {
    const passed = {
      VariableName: 'Passed',
      EvaluateOnlyOnce: true,
      ValueExpression: { Expression: '[Rpms]' },
    };
    const start = dashboard(
      [
        [
          showing("'first'"),
          widget({
            FreezePageChanges: true,
            Bindings: { InitialScreenIndex: formula('[Rpms]') },
            Variables: { DashboardVariables: [passed] },
          }),
          layer([]),
        ],
      ],
      [showing(COUNTING), showing('[variable.Passed]')],
      [showing("'other page'")],
    );
    const play = player();
    play(start, 1000, { rpms: int32(0) });
    const after = moveItems(start, 'Main.djson', 0, ['1'], place('2', 0));
    const frame = play(after, 1500, { rpms: int32(1) });
    expect(textInWidget(frame, '1.0', '0')).toBe('500');
    expect(textInWidget(frame, '1.0', '1')).toBe('0');
  });

  it('follows an item and its layer in every copy', () => {
    const play = player();
    const start = dashboard([[layer([showing(COUNTING)], { Repetitions: 0 }), layer([])]]);
    play(start, 1000);
    // The second copy starts later than the original.
    const repeated = updateItem(start, 'Main.djson', 0, '0', (item) =>
      item.kind === 'Layer' ? { ...item, props: { ...item.props, Repetitions: 1 } } : item,
    );
    play(repeated, 1200);

    const shifted = insertItems(repeated, place('0', 0), [showing(COUNTING)]);
    const inserted = play(shifted, 1500);
    expect([textAt(inserted, '0.1'), textInCopy(inserted, '0@2', 1)]).toEqual(['500', '300']);
    expect([textAt(inserted, '0.0'), textInCopy(inserted, '0@2', 0)]).toEqual(['0', '0']);

    const nested = play(moveItems(shifted, 'Main.djson', 0, ['0'], place('1', 0)), 1600);
    expect([textAt(nested, '0.0.1'), textInCopy(nested, '0.0@2', 1)]).toEqual(['600', '400']);

    const undone = play(repeated, 1700);
    expect([textAt(undone, '0.0'), textInCopy(undone, '0@2', 0)]).toEqual(['700', '500']);
  });

  it('tells the copies of a repeated layer inside a repeated layer apart', () => {
    const play = player();
    const index = 'repeatindex(1) * 10 + repeatindex()';
    // Copies that shared a memory would each see the number of the one before.
    const items = [showing(index), showing(`changed(1000, ${index})`)];
    const inner = layer(items, { Repetitions: 1 });
    const start = dashboard([[layer([inner], { Repetitions: 1 })]]);
    play(start, 0);
    const frame = play(insertItems(start, place('', 0), [showing("'new'")]), 100);
    expect([textAt(frame, '1.0.0'), textAt(frame, '1.0.1')]).toEqual(['11', 'False']);
    for (const [copy, number] of [
      ['1.0@2', '12'],
      ['1@2.0@2', '22'],
    ] as const) {
      expect([textInCopy(frame, copy, 0), textInCopy(frame, copy, 1)]).toEqual([number, 'False']);
    }
  });

  it('gives an item that moves into a repeated layer its own state in the new copies', () => {
    const play = player();
    const start = dashboard([[showing(COUNTING), layer([], { Repetitions: 1 })]]);
    play(start, 1000);
    const frame = play(moveItems(start, 'Main.djson', 0, ['0'], place('1', 0)), 1500);
    expect(textAt(frame, '0.0')).toBe('500');
    expect(textInCopy(frame, '0@2', 0)).toBe('0');
  });
});
