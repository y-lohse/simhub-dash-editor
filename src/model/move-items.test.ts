import { describe, expect, it } from 'vitest';
import type { DashboardPackage, Item, JsonObject } from './dashboard';
import { moveItems, planMove, type Distance } from './move-items';

const TYPE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.';

type Props = Record<string, unknown>;

const rectangle = (Left: number, Top: number, props: Props = {}): Item => ({
  kind: 'RectangleItem',
  props: {
    $type: `${TYPE}RectangleItem, SimHub.Plugins`,
    Left,
    Top,
    Width: 10,
    Height: 10,
    ...props,
  },
});
const layer = (...Childrens: Item[]): Item => ({
  kind: 'Layer',
  props: { $type: `${TYPE}Layer, SimHub.Plugins`, Childrens },
});
const group = (props: Props, ...Childrens: Item[]): Item => ({
  kind: 'GroupItem',
  props: {
    $type: `${TYPE}GroupItem, SimHub.Plugins`,
    Left: 100,
    Top: 100,
    Width: 200,
    Height: 200,
    ...props,
    Childrens,
  },
});
const opaque = (props: JsonObject): Item => ({
  kind: 'Opaque',
  props: { $type: `${TYPE}DialGaugeItem, SimHub.Plugins`, ...props },
});
const formula = (Expression: string) => ({
  Left: { kind: 'Formula' as const, props: { Mode: 2 as const, Formula: { Expression } } },
});
const topFormula = (Expression: string) => ({ Top: formula(Expression).Left });

function packageOf(...Items: Item[]): DashboardPackage {
  return {
    folderName: 'Test',
    main: {
      fileName: 'Test.djson',
      dashboard: { Screens: [{ Items }] },
      metadata: null,
      images: [],
    },
    widgets: [],
    fonts: [],
    otherFiles: [],
  };
}

/** The positions of every item that has one, by path. */
function positions(items: readonly Item[], prefix = ''): Record<string, [unknown, unknown]> {
  return Object.fromEntries(
    items.flatMap((each, index) => {
      const path = `${prefix}${String(index)}`;
      const own: [string, [unknown, unknown]][] =
        each.kind === 'Layer'
          ? []
          : [[path, [Reflect.get(each.props, 'Left'), Reflect.get(each.props, 'Top')]]];
      const children =
        each.kind === 'Layer' || each.kind === 'GroupItem' ? (each.props.Childrens ?? []) : [];
      return [...own, ...Object.entries(positions(children, `${path}.`))];
    }),
  );
}

function move(items: Item[], paths: string[], distance: Distance, live = true) {
  const source = packageOf(...items);
  const plan = planMove(items, paths, live);
  const moved = moveItems(source, 'Test.djson', 0, plan, distance);
  return { plan, source, moved, at: positions(moved.main.dashboard.Screens?.[0]?.Items ?? []) };
}

describe('moving items', () => {
  it('moves a plain item by whole pixels', () => {
    expect(move([rectangle(10, 20)], ['0'], { left: 3.4, top: -2.6 }).at).toEqual({
      '0': [13, 17],
    });
  });

  it('writes whole pixels, and leaves the value of a direction that did not move', () => {
    const moved = move([rectangle(10.4, 20.7)], ['0'], { left: 5, top: 0.2 });
    expect(moved.at).toEqual({ '0': [15, 20.7] });
  });

  it('is computed from the start, whatever was written before', () => {
    const items = [rectangle(10, 20)];
    const plan = planMove(items, ['0'], true);
    const first = moveItems(packageOf(...items), 'Test.djson', 0, plan, { left: 7, top: 7 });
    const second = moveItems(first, 'Test.djson', 0, plan, { left: 1, top: 0 });
    expect(positions(second.main.dashboard.Screens?.[0]?.Items ?? [])).toEqual({ '0': [11, 20] });
  });

  it('moves several items and keeps their distances', () => {
    const items = [rectangle(10, 20), rectangle(100, 200), rectangle(0, 0)];
    expect(move(items, ['0', '1'], { left: 5.5, top: 5.4 }).at).toEqual({
      '0': [16, 25],
      '1': [106, 205],
      '2': [0, 0],
    });
  });

  it('moves everything in a layer, through layers, and a group in it without its children', () => {
    const items = [
      layer(rectangle(1, 2), layer(rectangle(3, 4)), group({}, rectangle(5, 6))),
      rectangle(9, 9),
    ];
    expect(move(items, ['0'], { left: 10, top: 20 }).at).toEqual({
      '0.0': [11, 22],
      '0.1.0': [13, 24],
      '0.2': [110, 120],
      '0.2.0': [5, 6],
      '1': [9, 9],
    });
  });

  it('blocks a direction a formula sets for every moved item, in live mode only', () => {
    const items = [rectangle(10, 10, { Bindings: formula('1') }), rectangle(50, 50)];
    expect(move(items, ['0', '1'], { left: 5, top: 5 }).at).toEqual({
      '0': [10, 15],
      '1': [50, 55],
    });
    const written = move(items, ['0', '1'], { left: 5, top: 5 }, false);
    expect(written.at).toEqual({ '0': [15, 15], '1': [55, 55] });
    const [first] = written.moved.main.dashboard.Screens?.[0]?.Items ?? [];
    expect(Reflect.get(first?.props ?? {}, 'Bindings')).toEqual(formula('1'));
  });

  it('does not take a blank formula for one', () => {
    const items = [rectangle(10, 10, { Bindings: formula('  ') })];
    expect(planMove(items, ['0'], true).fixed).toEqual({ left: false, top: false });
  });

  it('blocks a layer for a blocked item deep inside it', () => {
    const items = [layer(rectangle(1, 1), layer(rectangle(2, 2, { Bindings: topFormula('1') })))];
    const moved = move(items, ['0'], { left: 5, top: 5 });
    expect(moved.at).toEqual({ '0.0': [6, 1], '0.1.0': [7, 2] });
    expect(moved.plan.blocked.map(({ path, block }) => [path, block.cause])).toEqual([
      ['0.1.0', 'formula'],
    ]);
  });

  it.each([
    ['a vertical stack that keeps its own Left', { ChildsPositioning: 1 }, [15, 10]],
    [
      'a vertical stack that aligns across',
      { ChildsPositioning: 1, ChildAlignmentHorizontal: 2 },
      [10, 10],
    ],
    ['a horizontal stack that keeps its own Top', { ChildsPositioning: 2 }, [10, 15]],
    [
      'a horizontal stack that aligns across',
      { ChildsPositioning: 2, ChildAlignmentVertical: 4 },
      [10, 10],
    ],
    ['a group that stretches', { ChildsPositioning: 3 }, [10, 10]],
    ['a group that places nothing', { ChildsPositioning: 0 }, [15, 15]],
    ['a layout SimHub does not know', { ChildsPositioning: 9 }, [15, 15]],
  ])('keeps a child where %s puts it, in both modes', (_, props, expected) => {
    const items = [group(props, rectangle(10, 10))];
    for (const live of [true, false]) {
      expect(move(items, ['0.0'], { left: 5, top: 5 }, live).at['0.0']).toEqual(expected);
    }
  });

  it('moves the contents of a layer in a stacking group, which the group does not place', () => {
    const items = [group({ ChildsPositioning: 1 }, layer(rectangle(10, 10)))];
    expect(move(items, ['0.0'], { left: 5, top: 5 }).at['0.0.0']).toEqual([15, 15]);
  });

  it('moves an item of an unknown type by its Left and Top only', () => {
    const dial = opaque({ Left: 1, Top: 2, Extra: { a: 1 }, Name: 'dial' });
    const moved = move([dial], ['0'], { left: 5, top: 5 });
    const [after] = moved.moved.main.dashboard.Screens?.[0]?.Items ?? [];
    expect(JSON.stringify(after?.props)).toBe(JSON.stringify({ ...dial.props, Left: 6, Top: 7 }));
  });

  it('blocks an item of an unknown type without readable numbers, or with a formula', () => {
    const unread = opaque({ Left: '1', Top: 2 });
    expect(planMove([unread], ['0'], false).fixed).toEqual({ left: true, top: true });
    const bound = opaque({
      Left: 1,
      Top: 2,
      Bindings: { Top: { Mode: 2, Formula: { Expression: '1' } } },
    });
    expect(planMove([bound], ['0'], true).fixed).toEqual({ left: false, top: true });
  });

  it.each([
    ['its own lock', [rectangle(1, 1, { IsFreezed: true }), rectangle(5, 5)], ['0', '1']],
    ['the lock of its layer', [layer(rectangle(1, 1)), rectangle(5, 5)], ['0', '1']],
    ['a locked item in a layer', [layer(layer(rectangle(1, 1, { IsFreezed: true })))], ['0']],
    ['the lock of its group', [group({ IsFreezed: true }, rectangle(1, 1))], ['0.0']],
  ])('moves nothing with %s, in both modes', (name, items, paths) => {
    const [first] = items;
    if (name === 'the lock of its layer' && first !== undefined) {
      Reflect.set(first.props, 'IsFreezed', true);
    }
    for (const live of [true, false]) {
      const moved = move(items, paths, { left: 5, top: 5 }, live);
      expect(moved.moved).toBe(moved.source);
      expect(moved.plan.blocked.map(({ block }) => block.cause)).toEqual(['lock']);
    }
  });

  it('moves a group that holds a locked item, which goes with it', () => {
    const items = [group({}, rectangle(1, 1, { IsFreezed: true }))];
    expect(move(items, ['0'], { left: 5, top: 5 }).at).toEqual({
      '0': [105, 105],
      '0.0': [1, 1],
    });
  });

  it('returns the dashboard itself when nothing moves', () => {
    const moved = move([rectangle(10, 20)], ['0'], { left: 0.4, top: 0 });
    expect(moved.moved).toBe(moved.source);
  });
});
