// Editing several items at once: docs/decisions/0035-editing-several-items.md.
import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { itemAtPath } from '../model/containers';
import { ITEM_ID, type DashboardPackage, type Item } from '../model/dashboard';
import { insertItems } from '../model/edit-structure';
import { serializeDjson } from '../model/export-djson';
import { parseDjson } from '../model/parse-djson';
import { fieldValue, settingChange } from './field-value';
import { NO_GUIDES } from './guides';
import { changedTo, startHistory, undone } from './history';
import {
  added,
  newStep,
  removeSettings,
  restoreStep,
  writeStep,
  type EditedItem,
} from './setting-step';
import { SETTINGS, type Setting } from './setting-table';
import { countFormulas, sharedSettings } from './shared-settings';
import { typedNumber } from './typed-number';
import { inspectedItem } from './use-item-inspection';

type Json = Record<string, unknown>;

const json = (type: string, rest: Json = {}): Json => ({
  $type: `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${type}, SimHub.Plugins`,
  ...rest,
});

function open(...Items: Json[]): DashboardPackage {
  const parsed = parseDjson(strToU8(JSON.stringify({ Screens: [{ Items }] })), 'Test.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  return {
    folderName: 'Test',
    main: { fileName: 'Test.djson', dashboard: parsed.value, metadata: null, images: null },
    widgets: [],
    fonts: [],
    otherFiles: [],
  };
}

const itemsOf = ({ main }: DashboardPackage): readonly Item[] =>
  main.dashboard.Screens?.[0]?.Items ?? [];
const parsedItems = (...items: Json[]) => itemsOf(open(...items));

function targets(dashboardPackage: DashboardPackage, ...paths: string[]) {
  return paths.map((path) => {
    const found = inspectedItem('Test.djson', 0, '0', path, itemsOf(dashboardPackage));
    if (found === null) throw new Error(`No item at ${path}`);
    return found;
  });
}

const written = (dashboardPackage: DashboardPackage) =>
  serializeDjson(dashboardPackage.main.dashboard);

function row(kind: Item['kind'], key: Setting['key']): Setting {
  const found = SETTINGS.find((setting) => setting.key === key && setting.kinds.includes(kind));
  if (found === undefined) throw new Error(`no row ${key}`);
  return found;
}
const LEFT = row('TextItem', 'Left');
const WIDTH = row('TextItem', 'Width');
const OPACITY = row('TextItem', 'Opacity');
const COLOUR = row('TextItem', 'TextColor');
const BACKGROUND = row('TextItem', 'BackgroundColor');

const values = (dashboardPackage: DashboardPackage, key: string) =>
  itemsOf(dashboardPackage).map(({ props }): unknown => Reflect.get(props, key));

const keysOf = (...items: Json[]) =>
  sharedSettings(parsedItems(...items), null).map(({ key }) => key);

describe('shared settings', () => {
  it('are all of a type’s for equal types, without the name', () => {
    const all = SETTINGS.filter(
      ({ key, kinds, shownWith }) =>
        kinds.includes('TextItem') && shownWith === undefined && key !== 'Name',
    );
    expect(keysOf(json('TextItem'), json('TextItem'))).toEqual(all.map(({ key }) => key));
  });

  it('are the common ones for different types', () => {
    const shared = keysOf(json('TextItem'), json('RectangleItem'));
    expect(shared).toEqual(keysOf(json('RectangleItem'), json('RectangleItem')));
    expect(shared).toEqual(
      expect.arrayContaining(['Left', 'Rotation', 'Visible', 'BorderStyle.BorderColor']),
    );
    expect(shared).not.toContain('Text');
    // A layer has no box of its own.
    expect(keysOf(json('TextItem'), json('Layer'))).toEqual([
      'Visible',
      'Opacity',
      'BlinkEnabled',
      'BlinkDelay',
      'BlinkPhasisInverted',
      'RenderingSkip',
      'MinimumRefreshIntervalMS',
    ]);
  });

  it('are not shared under one key with another meaning', () => {
    const [image, button, widget] = [json('ImageItem'), json('ButtonItem'), json('WidgetItem')];
    expect(keysOf(image, button)).toEqual(expect.arrayContaining(['Image', 'AutoSize']));
    expect(keysOf(image, widget)).not.toContain('AutoSize');
    expect(keysOf(json('LinearGaugeItem'), json('ArcGaugeItem'))).toContain('Value');
  });

  it('that depend on another one are shared when they show for every item', () => {
    const sized = json('ImageItem', { AutoSize: true });
    expect(keysOf(sized, sized)).toContain('AutoSizeScale');
    expect(keysOf(sized, json('ImageItem'))).not.toContain('AutoSizeScale');
    // "Start from" has other choices in a column than in a row.
    const [column, line] = [1, 2].map((ChildsPositioning) =>
      json('GroupItem', { ChildsPositioning }),
    );
    if (column === undefined || line === undefined) throw new Error('unreachable');
    expect(keysOf(column, column)).toContain('ChildsPositioningAlignment');
    expect(keysOf(column, line)).not.toContain('ChildsPositioningAlignment');
  });

  it('hold a widget’s first screen only for one widget file', () => {
    const [a, same, b] = ['A.djson', 'a.djson', 'B.djson'].map((FileName) =>
      json('WidgetItem', { FileName }),
    );
    if (a === undefined || same === undefined || b === undefined) throw new Error('unreachable');
    expect(keysOf(a, same)).toContain('InitialScreenIndex');
    expect(keysOf(a, b)).not.toContain('InitialScreenIndex');
  });

  it('of unsupported items are what can be edited on each', () => {
    const chart = json('ChartItem', { Left: 1, Top: 2, Width: 3, Height: 4 });
    expect(keysOf(chart, json('TextItem'))).toEqual(['Left', 'Top', 'Width', 'Height', 'Visible']);
    expect(keysOf(chart, json('ChartItem', { Left: 1, Top: 2, Width: '3' }))).toEqual([
      'Left',
      'Top',
      'Visible',
    ]);
    expect(keysOf(chart, json('MapItem', { Left: 'x', Top: 2, Width: 3 }))).toEqual(['Visible']);
  });

  it('count the items with a formula, unsupported ones included', () => {
    const Bindings = { Left: { Mode: 2, Formula: { Expression: '1' } } };
    const inspected = targets(
      open(
        json('TextItem', { Bindings }),
        json('TextItem'),
        json('ChartItem', { Left: 1, Top: 1, Bindings }),
      ),
      '0',
      '1',
      '2',
    );
    expect(countFormulas(inspected, 'Left')).toBe(2);
    expect(countFormulas(inspected, 'Top')).toBe(0);
  });
});

describe('changed settings', () => {
  const unchanged = { marked: false, resettable: false };
  const changed = { marked: true, resettable: true };
  const markedOnly = { marked: true, resettable: false };
  const skip = row('TextItem', 'RenderingSkip');
  const interval = row('TextItem', 'MinimumRefreshIntervalMS');

  it.each([
    ['absent default', OPACITY, {}, unchanged],
    ['written default', OPACITY, { Opacity: 100 }, unchanged],
    ['other value', OPACITY, { Opacity: 80 }, changed],
    ['unusable value', OPACITY, { Opacity: 'half' }, changed],
    ['unknown default', LEFT, { Left: 0 }, markedOnly],
    ['absent unknown default', LEFT, {}, unchanged],
    ['equivalent colour', COLOUR, { TextColor: '#ffffffff' }, unchanged],
    ['no frames skipped', skip, { RenderingSkip: 0 }, unchanged],
    ['no interval', interval, { MinimumRefreshIntervalMS: 0 }, unchanged],
    ['limited rate', skip, { RenderingSkip: 1 }, changed],
  ] as const)('%s', (_, setting, props, expected) => {
    const [item] = parsedItems(json('TextItem', props));
    if (item === undefined) throw new Error('Missing item');
    expect(settingChange(item, setting)).toEqual(expected);
    expect(fieldValue([item], [setting]).resettable).toBe(expected.resettable);
  });

  it('marks a formula even when its written value is the default', () => {
    const Bindings = { Opacity: { Mode: 2, Formula: { Expression: '50' } } };
    const inspected = targets(open(json('TextItem', { Opacity: 100, Bindings })), '0');
    const [one] = inspected;
    if (one === undefined) throw new Error('Missing item');
    expect(settingChange(one.item, OPACITY, countFormulas(inspected, 'Opacity') > 0)).toEqual(
      markedOnly,
    );
  });
});

describe('the value shown for several items', () => {
  const shown = (setting: Setting, ...items: Json[]) =>
    fieldValue(parsedItems(...items), [setting]);

  it('is the common one, or mixed', () => {
    const [red, blue] = ['#FFFF0000', '#FF0000FF'].map((TextColor) =>
      json('TextItem', { TextColor }),
    );
    if (red === undefined || blue === undefined) throw new Error('unreachable');
    expect(shown(COLOUR, red, red)).toMatchObject({ value: '#FFFF0000', mixed: false });
    expect(shown(COLOUR, red, blue)).toMatchObject({
      value: null,
      mixed: true,
      first: '#FFFF0000',
    });
  });

  it('compares what the field shows, with the defaults', () => {
    const unset = json('TextItem');
    expect(shown(COLOUR, unset, json('TextItem', { TextColor: '#ffffffff' }))).toMatchObject({
      value: '#FFFFFFFF',
      mixed: false,
      untouched: false,
      resettable: false,
    });
    expect(shown(COLOUR, unset, json('TextItem', { TextColor: '#FF000000' })).mixed).toBe(true);
    // The two types have different defaults for the same key only through the file.
    expect(shown(LEFT, json('TextItem', { Left: 0 }), unset).mixed).toBe(true);
    const lines = ['a\r\nb', 'a\nb'].map((Text) => json('TextItem', { Text }));
    expect(shown(row('TextItem', 'Text'), ...lines).mixed).toBe(false);
    const images = [json('ImageItem', { Image: 'None' }), json('ImageItem')];
    expect(shown(row('ImageItem', 'Image'), ...images).mixed).toBe(false);
  });

  it('counts the items with a value that cannot be used', () => {
    const items = [{ Opacity: 'half' }, { Opacity: 50 }, { Opacity: null }];
    expect(shown(OPACITY, ...items.map((rest) => json('TextItem', rest)))).toMatchObject({
      mixed: true,
      unreadable: '"half"',
      unreadableItems: 2,
    });
  });
});

describe('a typed number', () => {
  it('is an amount for several items when it starts with +', () => {
    expect(typedNumber('+10', true)).toEqual({ by: 10 });
    expect(typedNumber(' +-10', true)).toEqual({ by: -10 });
    expect(typedNumber('+2*5', true)).toEqual({ by: 10 });
    expect(typedNumber('-10', true)).toEqual({ to: -10 });
    expect(typedNumber('5+10', true)).toEqual({ to: 15 });
    expect(typedNumber('*2', true)).toBeUndefined();
    expect(typedNumber('+10', false)).toEqual({ to: 10 });
  });
});

describe('writing several items', () => {
  const start = open(
    json('TextItem', { Left: 10, Opacity: 95, Odd: { b: 1 } }),
    json('RectangleItem', { Left: 200.5, Opacity: 20 }),
    json('TextItem', { Top: 5 }),
    json('EllipseItem', { Left: 7 }),
  );
  const all = targets(start, '0', '1', '2');

  it('sets a value on each and leaves the rest alone', () => {
    const after = writeStep(newStep(), start, all, [LEFT], () => 200.5);
    expect(values(after, 'Left')).toEqual([200.5, 200.5, 200.5, 7]);
    // Those that had the value, or are not edited, are the same objects.
    expect(itemsOf(after)[1]).toBe(itemsOf(start)[1]);
    expect(itemsOf(after)[3]).toBe(itemsOf(start)[3]);
    expect(written(after)).toBe(
      written(
        open(
          json('TextItem', { Left: 200.5, Opacity: 95, Odd: { b: 1 } }),
          json('RectangleItem', { Left: 200.5, Opacity: 20 }),
          json('TextItem', { Top: 5, Left: 200.5 }),
          json('EllipseItem', { Left: 7 }),
        ),
      ),
    );
  });

  it('does not write out a default', () => {
    // Opacity is 100 by default.
    const after = writeStep(newStep(), start, all, [OPACITY], () => 100);
    expect(values(after, 'Opacity')).toEqual([100, 100, undefined, undefined]);
    expect(itemsOf(after)[2]).toBe(itemsOf(start)[2]);
    expect(writeStep(newStep(), after, all, [OPACITY], () => 100)).toBe(after);
  });

  it('adds to each item’s own value, within the limits', () => {
    const after = writeStep(newStep(), start, all, [LEFT], added(10, 'now'));
    // An item without a value has none to add to.
    expect(values(after, 'Left')).toEqual([20, 210.5, undefined, 7]);
    expect(
      values(writeStep(newStep(), start, all, [OPACITY], added(10, 'now')), 'Opacity'),
    ).toEqual([100, 30, undefined, undefined]);
  });

  it('counts a drag from the start, so an item at its limit keeps its distance', () => {
    const step = newStep();
    const far = writeStep(step, start, all, [OPACITY], added(-50, 'start'));
    expect(values(far, 'Opacity')).toEqual([45, 0, 50, undefined]);
    // A move of the pointer that changes no value makes no new objects.
    expect(writeStep(step, far, all, [OPACITY], added(-50, 'start'))).toBe(far);
    const near = writeStep(step, far, all, [OPACITY], added(-10, 'start'));
    expect(values(near, 'Opacity')).toEqual([85, 10, 90, undefined]);
    // Back at the start, each is the object it was, without keys it did not have.
    const back = writeStep(step, near, all, [OPACITY], added(0, 'start'));
    expect(itemsOf(back).every((item, i) => item === itemsOf(start)[i])).toBe(true);
  });

  it('is one undo step, and Esc brings each own value back', () => {
    const step = newStep();
    let history = startHistory(start, NO_GUIDES);
    const put = (after: DashboardPackage) => {
      history = changedTo(history, { dashboardPackage: after }, step.gesture);
    };
    put(writeStep(step, start, all, [LEFT], () => 1));
    put(writeStep(step, history.present.dashboardPackage, all, [LEFT], () => 2));
    expect(history.past.map((version) => version.dashboardPackage)).toEqual([start]);
    expect(undone(history).present.dashboardPackage).toBe(start);
    put(restoreStep(step, history.present.dashboardPackage, all));
    expect(history.past).toEqual([]);
    expect(values(history.present.dashboardPackage, 'Left')).toEqual(values(start, 'Left'));
  });

  it('writes the parts of a set, each from its own value', () => {
    const [top, left] = [
      row('TextItem', 'BorderStyle.BorderTop'),
      row('TextItem', 'BorderStyle.BorderLeft'),
    ];
    const bordered = open(
      json('TextItem', { BorderStyle: { BorderTop: 3 } }),
      json('RectangleItem'),
    );
    const after = writeStep(
      newStep(),
      bordered,
      targets(bordered, '0', '1'),
      [top, left],
      added(2, 'now'),
    );
    expect(values(after, 'BorderStyle')).toEqual([
      { BorderTop: 5, BorderLeft: 2 },
      { BorderTop: 2, BorderLeft: 2 },
    ]);
  });

  it('writes a container and what is in it once each', () => {
    const nested = open(
      json('GroupItem', { Left: 100, Childrens: [json('TextItem', { Left: 5 })] }),
    );
    // Whatever the order, and also when taken back.
    for (const paths of [
      ['0', '0.0'],
      ['0.0', '0'],
    ]) {
      const step = newStep();
      const both = targets(nested, ...paths);
      const after = writeStep(step, nested, both, [LEFT], added(10, 'start'));
      const lefts = (one: DashboardPackage) =>
        ['0', '0.0'].map((path): unknown =>
          Reflect.get(itemAtPath(itemsOf(one), path)?.props ?? {}, 'Left'),
        );
      expect(lefts(after)).toEqual([110, 15]);
      expect(lefts(writeStep(step, after, both, [LEFT], added(20, 'start')))).toEqual([120, 25]);
      expect(lefts(restoreStep(step, after, both))).toEqual([100, 5]);
    }
  });

  it('leaves out an item that is no longer there', () => {
    const place = { fileName: 'Test.djson', screenIndex: 0, container: '', index: 0 };
    const [added1] = parsedItems(json('RectangleItem', { Left: 1 }));
    if (added1 === undefined) throw new Error('unreachable');
    const shifted = insertItems(start, place, [added1]);
    const after = writeStep(newStep(), shifted, all, [LEFT], () => 50);
    expect(written(after)).toBe(written(shifted));
  });

  it('resets every item that has something to reset', () => {
    const after = removeSettings(start, all, [OPACITY], false);
    expect(values(after, 'Opacity')).toEqual([undefined, undefined, undefined, undefined]);
    expect(itemsOf(after)[2]).toBe(itemsOf(start)[2]);
    // Without a known default there is nothing to go back to.
    expect(removeSettings(start, all, [WIDTH, LEFT], false)).toBe(start);
  });

  it('writes the box of the automatically sized images only', () => {
    const base = open(
      json('ImageItem', { Image: 'a', AutoSize: true, Width: 1, Height: 1 }),
      json('ImageItem', { Image: 'b', Width: 1, Height: 1 }),
    );
    const { main } = base;
    const pictures: DashboardPackage = {
      ...base,
      main: {
        ...main,
        dashboard: { ...main.dashboard, Images: [{ Name: 'c', Width: 40, Height: 30 }] },
      },
    };
    const step = newStep();
    const both: EditedItem[] = targets(pictures, '0', '1');
    const after = writeStep(step, pictures, both, [row('ImageItem', 'Image')], () => 'c');
    expect(values(after, 'Image')).toEqual(['c', 'c']);
    expect(values(after, 'Width')).toEqual([40, 1]);
    expect(values(restoreStep(step, after, both), 'Width')).toEqual([1, 1]);
  });

  it('replaces a value of the wrong type where the file had it', () => {
    const odd = open(json('TextItem', { BackgroundColor: 5, Top: 1 }), json('TextItem'));
    const after = writeStep(
      newStep(),
      odd,
      targets(odd, '0', '1'),
      [BACKGROUND],
      () => '#FF000000',
    );
    expect(written(after)).toBe(
      written(
        open(
          json('TextItem', { BackgroundColor: '#FF000000', Top: 1 }),
          json('TextItem', { BackgroundColor: '#FF000000' }),
        ),
      ),
    );
    expect(itemsOf(after)[0]?.[ITEM_ID]).toBe(itemsOf(odd)[0]?.[ITEM_ID]);
  });
});
