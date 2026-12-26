import { describe, expect, it } from 'vitest';
import {
  deleteItems,
  duplicateItems,
  freeName,
  insertCopies,
  splitByLock,
  widgetLoop,
} from './copy-items';
import { childItems, itemAtPath } from './containers';
import { ITEM_ID, type DashboardPackage, type Item } from './dashboard';
import { parseDjson } from './parse-djson';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const type = (name: string) => `${MODELS}.${name}, SimHub.Plugins`;
const GUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const OLD = '11111111-2222-3333-4444-555555555555';

function file(fileName: string, Items: object[]) {
  const json = JSON.stringify({ Screens: [{ Name: 'One', Items }] });
  const parsed = parseDjson(new TextEncoder().encode(json), fileName);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return { fileName, dashboard: parsed.value, metadata: null, images: null };
}

function packageOf(Items: object[], widgets: [string, object[]][] = []): DashboardPackage {
  return {
    folderName: 'T',
    main: file('T.djson', Items),
    widgets: widgets.map(([name, items]) => file(name, items)),
    fonts: [],
    otherFiles: [],
  };
}

const itemsOf = (dashboardPackage: DashboardPackage): Item[] =>
  dashboardPackage.main.dashboard.Screens?.[0]?.Items ?? [];
const screen = { fileName: 'T.djson', screenIndex: 0 };
const names = (items: readonly Item[]) => items.map((item) => item.props['Name']);
const childrenAt = (items: readonly Item[], index: number) =>
  items.slice(index, index + 1).flatMap(childItems);
const propsAt = (items: readonly Item[], path: string): Record<string, unknown> => ({
  ...itemAtPath(items, path)?.props,
});

const text = (Name: string, more: object = {}) => ({ $type: type('TextItem'), Name, ...more });
const widget = (FileName: string, more: object = {}) => ({
  $type: type('WidgetItem'),
  FileName,
  ...more,
});

describe('freeName', () => {
  it.each([
    ['Text 1', ['Text 1'], 'Text 2'],
    ['Text 1', ['Text 1', 'Text 2', 'Text 4'], 'Text 3'],
    ['Text 3', ['Text 3'], 'Text 1'],
    ['Text 1', [], 'Text 1'],
    ['box', ['box'], 'box 2'],
    ['box', ['box', 'box 2'], 'box 3'],
    ['box 2', ['box', 'box 2'], 'box 3'],
    ['P1', ['P1'], 'P2'],
    ['100', ['100'], '100 2'],
  ])('gives %s, with %j taken, %s', (name, taken, expected) => {
    expect(freeName(name, new Set(taken))).toBe(expected);
  });
});

describe('duplicateItems', () => {
  it('puts each copy right in front of its original, in order, with free names', () => {
    const source = packageOf([text('Text 1'), text('Text 2'), text('other'), { $type: 'X' }]);
    const added = duplicateItems(source, screen, ['1', '0']);
    expect(names(itemsOf(added.dashboardPackage))).toEqual([
      'Text 1',
      'Text 3',
      'Text 2',
      'Text 4',
      'other',
      undefined,
    ]);
    expect(added.paths).toEqual(['1', '3']);
  });

  it('leaves an unnamed item unnamed and the names of contents as they are', () => {
    const source = packageOf([
      { $type: type('Layer'), Name: 'rows', Childrens: [text('Text 1')] },
      { $type: type('TextItem') },
    ]);
    const copies = itemsOf(duplicateItems(source, screen, ['0', '1']).dashboardPackage);
    expect(names(copies)).toEqual(['rows', 'rows 2', undefined, undefined]);
    expect(names(childrenAt(copies, 1))).toEqual(['Text 1']);
  });

  it('renews the ids SimHub writes at every depth, unknown items and their contents too', () => {
    const source = packageOf([
      {
        $type: type('Layer'),
        Childrens: [
          widget('w', { WidgetUniqueInstanceId: OLD, Id: OLD, Sid: 4 }),
          {
            $type: type('ChartItem'),
            Sid: 7,
            Childrens: [widget('w', { WidgetUniqueInstanceId: OLD, Sid: 0 })],
          },
        ],
      },
    ]);
    const added = duplicateItems(source, screen, ['0']);
    const copies = itemsOf(added.dashboardPackage);
    const first = propsAt(copies, '1.0');
    const button = propsAt(copies, '1.1');
    expect(first['WidgetUniqueInstanceId']).toMatch(GUID);
    expect(first['Id']).toMatch(GUID);
    expect(first['Id']).not.toBe(first['WidgetUniqueInstanceId']);
    expect([first['Sid'], button['Sid']]).toEqual([8, 9]);
    expect(button['Childrens']).toMatchObject([{ Sid: 0 }]);
    expect(JSON.stringify(button['Childrens'])).not.toContain(OLD);
    expect(itemsOf(added.dashboardPackage)[0]).toBe(itemsOf(source)[0]);
    const ids = [0, 1].flatMap((i) => {
      const layer = copies.slice(i, i + 1);
      return [...layer, ...layer.flatMap(childItems)].map((item) => item[ITEM_ID]);
    });
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps undeclared keys, formulas, the lock and the order of the keys', () => {
    const item = text('a', {
      Mystery: { deep: [1] },
      IsFreezed: true,
      Bindings: { Left: { Formula: { Expression: '1+1' }, Mode: 2 } },
    });
    const added = duplicateItems(packageOf([item]), screen, ['0']).dashboardPackage;
    const [original, copy] = itemsOf(added);
    expect(Object.keys(copy?.props ?? {})).toEqual(Object.keys(original?.props ?? {}));
    expect(copy?.props).toEqual({ ...original?.props, Name: 'a 2' });
  });
});

describe('insertCopies', () => {
  it('keeps a name that is free on the screen', () => {
    const source = packageOf([text('Text 1')]);
    const items = itemsOf(source);
    const without = deleteItems(source, screen, ['0']);
    const added = insertCopies(without, { ...screen, container: '', index: 0 }, items);
    expect(names(itemsOf(added.dashboardPackage))).toEqual(['Text 1']);
    expect(added.paths).toEqual(['0']);
  });
});

describe('splitByLock', () => {
  it('holds back locked items, what is in a locked container, and what holds a locked item', () => {
    const items = itemsOf(
      packageOf([
        text('locked', { IsFreezed: true }),
        { $type: type('Layer'), IsFreezed: true, Childrens: [text('in locked')] },
        {
          $type: type('Layer'),
          Childrens: [{ $type: type('Layer'), Childrens: [text('deep', { IsFreezed: true })] }],
        },
        { $type: type('ChartItem'), Childrens: [text('raw', { IsFreezed: true })] },
        { $type: type('Layer'), Childrens: [text('free')] },
      ]),
    );
    expect(splitByLock(items, ['0', '1', '1.0', '2', '3', '4', '4.0'])).toEqual({
      locked: ['0', '1', '1.0', '2', '3'],
      free: ['4', '4.0'],
    });
  });
});

describe('widgetLoop', () => {
  const source = packageOf(
    [widget('Outer.djson')],
    [
      ['Outer.djson', [widget('inner.djson')]],
      ['Inner.djson', [text('x')]],
    ],
  );
  const holding = (name: string) =>
    itemsOf(packageOf([{ $type: type('Layer'), Childrens: [widget(name)] }]));

  it('names a widget that is, or holds, the file it goes into', () => {
    expect(widgetLoop(source, 'Inner.djson', holding('inner.djson'))).toBe('inner.djson');
    expect(widgetLoop(source, 'Inner.djson', holding('Outer.djson'))).toBe('Outer.djson');
    // Through the dashboard's own file, which shows "Outer.djson".
    expect(widgetLoop(source, 'Inner.djson', holding('T.djson'))).toBe('T.djson');
  });

  it('allows any other', () => {
    expect(widgetLoop(source, 'Outer.djson', holding('Inner.djson'))).toBeNull();
    expect(widgetLoop(source, 'T.djson', holding('Outer.djson'))).toBeNull();
    expect(widgetLoop(source, 'Inner.djson', holding('Missing.djson'))).toBeNull();
  });
});
