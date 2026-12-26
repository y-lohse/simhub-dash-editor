import { describe, expect, it } from 'vitest';
import type { DashboardPackage, Item } from './dashboard';
import { serializeDjson } from './export-djson';
import { UPRIGHT, type Box } from './geometry';
import {
  HANDLES,
  planResize,
  resize,
  resizeHandles,
  resizeItems,
  type DrawnItem,
  type Handle,
  type ResizePlan,
} from './resize-items';

const TYPE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.';

type Props = Record<string, unknown>;

const rectangle = (
  Left: number,
  Top: number,
  Width: number,
  Height: number,
  props: Props = {},
): Item => ({
  kind: 'RectangleItem',
  props: { $type: `${TYPE}RectangleItem, SimHub.Plugins`, Left, Top, Width, Height, ...props },
});
const image = (props: Props): Item => ({
  kind: 'ImageItem',
  props: {
    $type: `${TYPE}ImageItem, SimHub.Plugins`,
    Left: 10,
    Top: 10,
    Width: 100,
    Height: 50,
    Image: 'part',
    AutoSize: true,
    AutoSizeScale: 0.5,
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
    Left: 0,
    Top: 0,
    Width: 400,
    Height: 400,
    ...props,
    Childrens,
  },
});
const formula = (...keys: string[]) => ({
  Bindings: Object.fromEntries(
    keys.map((key) => [key, { kind: 'Formula', props: { Mode: 2, Formula: { Expression: '1' } } }]),
  ),
});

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

const itemsOf = (dashboardPackage: DashboardPackage) =>
  dashboardPackage.main.dashboard.Screens?.[0]?.Items ?? [];

function at(items: readonly Item[], path: string): Item {
  const [index, ...rest] = path.split('.').map(Number);
  const item = items[index ?? -1];
  if (item === undefined) throw new Error(path);
  if (rest.length === 0) return item;
  if (item.kind !== 'Layer' && item.kind !== 'GroupItem') throw new Error(path);
  return at(item.props.Childrens ?? [], rest.join('.'));
}

/** As the renderer would say: the written box, skew and `Rotation`. */
const drawnIn =
  (items: readonly Item[]) =>
  (path: string): DrawnItem => {
    const props: Record<string, unknown> = { ...at(items, path).props };
    const number = (key: string) => Number(props[key] ?? 0);
    return {
      box: {
        left: number('Left'),
        top: number('Top'),
        width: number('Width'),
        height: number('Height'),
      },
      turn: {
        skewX: number('SkewAngleX'),
        skewY: number('SkewAngleY'),
        rotation: number('Rotation'),
      },
      imageKnown: true,
    };
  };

function planFor(paths: string[], items: Item[], live = true): ResizePlan {
  const plan = planResize(items, paths, drawnIn(items), live);
  if (plan === null) throw new Error('Cannot be resized');
  return plan;
}

function handle(name: string): Handle {
  return {
    x: name.includes('w') ? -1 : name.includes('e') ? 1 : 0,
    y: name.includes('n') ? -1 : name.includes('s') ? 1 : 0,
  };
}

const names = (handles: readonly Handle[]) =>
  handles.map(({ x, y }) => `${['n', '', 's'][y + 1] ?? ''}${['w', '', 'e'][x + 1] ?? ''}`);

interface Options {
  keys?: ('shift' | 'alt')[];
  live?: boolean;
}

/** The items' boxes after dragging the handle `name` by `x`, `y`. */
function dragged(
  items: Item[],
  name: string,
  x: number,
  y: number,
  { keys = [], live = true }: Options = {},
  paths = ['0'],
): Box[] {
  const plan = planFor(paths, items, live);
  const result = resize(
    plan,
    handle(name),
    { x, y },
    { keepRatio: keys.includes('shift'), fromCentre: keys.includes('alt') },
  );
  const written = itemsOf(resizeItems(packageOf(...items), 'Test.djson', 0, plan, result));
  return plan.targets.map(({ path }) => drawnIn(written)(path).box);
}

const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
});

describe('one item', () => {
  const plain = [rectangle(100, 100, 200, 100)];

  it.each([
    ['n', box(100, 110, 200, 90)],
    ['ne', box(100, 110, 220, 90)],
    ['e', box(100, 100, 220, 100)],
    ['se', box(100, 100, 220, 110)],
    ['s', box(100, 100, 200, 110)],
    ['sw', box(120, 100, 180, 110)],
    ['w', box(120, 100, 180, 100)],
    ['nw', box(120, 110, 180, 90)],
  ])('%s moves its sides only', (name, expected) => {
    expect(dragged(plain, name, 20, 10)).toEqual([expected]);
  });

  it('Shift keeps the proportions, by the side that changes most', () => {
    expect(dragged(plain, 'se', 20, 30, { keys: ['shift'] })).toEqual([box(100, 100, 260, 130)]);
    expect(dragged(plain, 'nw', 100, 10, { keys: ['shift'] })).toEqual([box(200, 150, 100, 50)]);
    // A side handle keeps the middle of the opposite side.
    expect(dragged(plain, 'e', 20, 0, { keys: ['shift'] })).toEqual([box(100, 95, 220, 110)]);
    expect(dragged(plain, 'n', 0, -10, { keys: ['shift'] })).toEqual([box(90, 90, 220, 110)]);
  });

  it('Alt resizes from the centre, with Shift in proportion', () => {
    expect(dragged(plain, 'e', 20, 0, { keys: ['alt'] })).toEqual([box(80, 100, 240, 100)]);
    expect(dragged(plain, 'nw', 20, 10, { keys: ['alt'] })).toEqual([box(120, 110, 160, 80)]);
    expect(dragged(plain, 'e', 20, 0, { keys: ['alt', 'shift'] })).toEqual([box(80, 90, 240, 120)]);
  });

  it('stops at 1 px past the opposite side, without flipping', () => {
    expect(dragged(plain, 'w', 500, 0)).toEqual([box(299, 100, 1, 100)]);
    expect(dragged(plain, 'n', 0, 500)).toEqual([box(100, 199, 200, 1)]);
    expect(dragged(plain, 'se', -900, -900, { keys: ['shift'] })).toEqual([box(100, 100, 2, 1)]);
  });

  it('writes whole pixels, and leaves what did not change as it was', () => {
    const fractional = [rectangle(10.5, 20.25, 30.4, 40.6)];
    expect(dragged(fractional, 'e', 5, 0)).toEqual([box(10.5, 20.25, 35, 40.6)]);
    expect(dragged(fractional, 'w', 5, 0)).toEqual([box(16, 20.25, 25, 40.6)]);
  });

  it('writes nothing for a handle that did not move', () => {
    const before = packageOf(...plain);
    const plan = planFor(['0'], plain);
    const still = resize(plan, handle('se'), { x: 0, y: 0 }, { keepRatio: true, fromCentre: true });
    expect(resizeItems(before, 'Test.djson', 0, plan, still)).toBe(before);
  });

  it('keeps the opposite side in place when turned', () => {
    // At 90° the item's right is down: its centre goes 10 down, for 20 more width.
    const quarter = [rectangle(100, 100, 200, 100, { Rotation: 90 })];
    expect(dragged(quarter, 'e', 20, 0)).toEqual([box(90, 110, 220, 100)]);
    expect(dragged(quarter, 's', 0, 20)).toEqual([box(90, 90, 200, 120)]);
    const half = [rectangle(100, 100, 200, 100, { Rotation: 180 })];
    expect(dragged(half, 'e', 20, 0)).toEqual([box(80, 100, 220, 100)]);
    // At 30°, the centre goes (8.66, 5): the position is rounded after the size.
    const turned = [rectangle(100, 100, 200, 100, { Rotation: 30 })];
    expect(dragged(turned, 'e', 20, 0)).toEqual([box(99, 105, 220, 100)]);
    expect(dragged(turned, 'e', 20, 0, { keys: ['alt'] })).toEqual([box(80, 100, 240, 100)]);
    expect(dragged(turned, 'e', 20, 0, { keys: ['shift'] })).toEqual([box(99, 100, 220, 110)]);
  });

  it.each(HANDLES.map((each) => [names([each])[0] ?? '', each] as const))(
    '%s of a turned item keeps its opposite point within a pixel, with any modifier',
    (name, { x, y }) => {
      const turned = [rectangle(100, 100, 201, 99, { Rotation: 37 })];
      // Where the point at (sideX, sideY) half sizes from the centre is drawn.
      const point = ({ left, top, width, height }: Box, sideX: number, sideY: number) => {
        const radians = (37 * Math.PI) / 180;
        const [dx, dy] = [(sideX * width) / 2, (sideY * height) / 2];
        return [
          left + width / 2 + dx * Math.cos(radians) - dy * Math.sin(radians),
          top + height / 2 + dx * Math.sin(radians) + dy * Math.cos(radians),
        ] as const;
      };
      const start = drawnIn(turned)('0').box;
      const modifiers: NonNullable<Options['keys']>[] = [[], ['shift'], ['alt'], ['alt', 'shift']];
      for (const keys of modifiers) {
        const [after = start] = dragged(turned, name, x * 33 + 7, y * 21 + 3, { keys });
        const fixed = keys.includes('alt') ? [0, 0] : [-x, -y];
        const [was, is] = [start, after].map((each) => point(each, fixed[0] ?? 0, fixed[1] ?? 0));
        expect(after).not.toEqual(start);
        expect(
          Math.hypot((is?.[0] ?? 0) - (was?.[0] ?? 0), (is?.[1] ?? 0) - (was?.[1] ?? 0)),
        ).toBeLessThan(1);
      }
    },
  );

  it('changes a text box, not its font size', () => {
    const text: Item[] = [
      {
        kind: 'TextItem',
        props: {
          $type: `${TYPE}TextItem, SimHub.Plugins`,
          Left: 0,
          Top: 0,
          Width: 100,
          Height: 40,
          FontSize: 30,
        },
      },
    ];
    const plan = planFor(['0'], text);
    const result = resize(
      plan,
      handle('se'),
      { x: 100, y: 40 },
      { keepRatio: false, fromCentre: false },
    );
    const [written] = itemsOf(resizeItems(packageOf(...text), 'Test.djson', 0, plan, result));
    expect(written?.props).toEqual({ ...text[0]?.props, Width: 200, Height: 80 });
  });

  it('changes a group’s own box, not its children', () => {
    const child = rectangle(1, 2, 3, 4);
    const items = [group({}, child)];
    const plan = planFor(['0'], items);
    const result = resize(
      plan,
      handle('e'),
      { x: -100, y: 0 },
      { keepRatio: false, fromCentre: false },
    );
    const [written] = itemsOf(resizeItems(packageOf(...items), 'Test.djson', 0, plan, result));
    expect(written?.props).toEqual({ ...items[0]?.props, Width: 300 });
  });
});

describe('several items', () => {
  const two = [rectangle(0, 0, 100, 50), rectangle(200, 100, 100, 100)];
  const both = ['0', '1'];

  it('scales positions and sizes within the common outline', () => {
    expect(planFor(both, two).frame).toEqual({ box: box(0, 0, 300, 200), turn: UPRIGHT });
    expect(dragged(two, 'se', 300, 200, {}, both)).toEqual([
      box(0, 0, 200, 100),
      box(400, 200, 200, 200),
    ]);
    expect(dragged(two, 'w', 150, 0, {}, both)).toEqual([
      box(150, 0, 50, 50),
      box(250, 100, 50, 100),
    ]);
    expect(dragged(two, 'e', 300, 0, { keys: ['alt'] }, both)).toEqual([
      box(-300, 0, 300, 50),
      box(300, 100, 300, 100),
    ]);
    expect(dragged(two, 'e', 300, 0, { keys: ['shift'] }, both)).toEqual([
      box(0, -100, 200, 100),
      box(400, 100, 200, 200),
    ]);
  });

  it('scales a layer’s contents, keeping borders and radii', () => {
    const style = { BorderStyle: { BorderTop: 4, RadiusTopLeft: 8 } };
    const items = [layer(rectangle(0, 0, 100, 50, style), layer(rectangle(200, 100, 100, 100)))];
    const plan = planFor(['0'], items);
    expect(plan.single).toBe(false);
    const result = resize(
      plan,
      handle('se'),
      { x: 300, y: 200 },
      { keepRatio: false, fromCentre: false },
    );
    const written = itemsOf(resizeItems(packageOf(...items), 'Test.djson', 0, plan, result));
    expect(at(written, '0.0').props).toEqual({
      ...at(items, '0.0').props,
      Width: 200,
      Height: 100,
    });
    expect(drawnIn(written)('0.1.0').box).toEqual(box(400, 200, 200, 200));
  });

  it('stretches a turned item along its own axes, which skews nothing', () => {
    // At 90° its width runs down the screen: a wider outline makes it higher.
    const items = [rectangle(100, 100, 100, 50, { Rotation: 90 }), rectangle(0, 0, 50, 50)];
    expect(planFor(both, items).frame.box).toEqual(box(0, 0, 175, 175));
    expect(dragged(items, 'e', 175, 0, {}, both)).toEqual([
      box(250, 75, 100, 100),
      box(0, 0, 100, 50),
    ]);
  });

  it.each(HANDLES.map((each) => [names([each])[0] ?? '', each] as const))(
    '%s keeps the opposite side of the outline within a pixel around items at 45°',
    (name, { x, y }) => {
      const items = [rectangle(0, 0, 100, 40, { Rotation: 45 }), rectangle(150, 80, 60, 60)];
      const before = planFor(both, items).frame.box;
      const written = dragged(items, name, x * 120, y * 90, {}, both);
      const after = planFor(both, [
        rectangle(0, 0, 0, 0, {
          ...written[0],
          Left: written[0]?.left,
          Top: written[0]?.top,
          Width: written[0]?.width,
          Height: written[0]?.height,
          Rotation: 45,
        }),
        rectangle(
          written[1]?.left ?? 0,
          written[1]?.top ?? 0,
          written[1]?.width ?? 0,
          written[1]?.height ?? 0,
        ),
      ]).frame.box;
      if (x === 1) expect(Math.abs(after.left - before.left)).toBeLessThan(1);
      if (x === -1)
        expect(Math.abs(after.left + after.width - before.left - before.width)).toBeLessThan(1);
      if (y === 1) expect(Math.abs(after.top - before.top)).toBeLessThan(1);
      if (y === -1)
        expect(Math.abs(after.top + after.height - before.top - before.height)).toBeLessThan(1);
    },
  );

  it('makes every item 1 px past the opposite side', () => {
    expect(dragged(two, 'e', -900, 0, {}, both)).toEqual([box(0, 0, 1, 50), box(0, 100, 1, 100)]);
  });
});

describe('an image with automatic size', () => {
  const items = [image({})];
  const written = (name: string, x: number, y: number, of = items) => {
    const plan = planFor(['0'], of);
    const result = resize(plan, handle(name), { x, y }, { keepRatio: false, fromCentre: false });
    return itemsOf(resizeItems(packageOf(...of), 'Test.djson', 0, plan, result))[0]?.props;
  };

  it('keeps its proportions and writes its scale, width and height', () => {
    // 200 × 100 pixels at 0.5.
    expect(written('se', 20, 0)).toEqual({
      ...items[0]?.props,
      Width: 120,
      Height: 60,
      AutoSizeScale: 0.6,
    });
    expect(written('s', 0, -10)).toMatchObject({ Left: 20, Top: 10, Width: 80, Height: 40 });
    expect(written('e', 20, 0)).toMatchObject({ Left: 10, Top: 5, AutoSizeScale: 0.6 });
  });

  it('writes the size SimHub draws, whatever the file had', () => {
    const stale = [image({ Width: 7, Height: 7 })];
    const plan = planResize(
      stale,
      ['0'],
      () => ({ box: box(10, 10, 100, 50), turn: UPRIGHT, imageKnown: true }),
      true,
    );
    if (plan === null) throw new Error('Cannot be resized');
    const result = resize(
      plan,
      handle('se'),
      { x: 100, y: 0 },
      { keepRatio: false, fromCentre: false },
    );
    const [item] = itemsOf(resizeItems(packageOf(...stale), 'Test.djson', 0, plan, result));
    expect(item?.props).toMatchObject({ Width: 200, Height: 100 });
  });

  it('leaves the scale out of the exported file at 1, as the panel does', () => {
    const exported = (of: Item, x: number) => {
      const plan = planFor(['0'], [of]);
      const result = resize(
        plan,
        handle('se'),
        { x, y: 0 },
        { keepRatio: false, fromCentre: false },
      );
      return serializeDjson(
        resizeItems(packageOf(of), 'Test.djson', 0, plan, result).main.dashboard,
      );
    };
    // 0.5 of 200 × 100 pixels, doubled.
    const doubled = exported(image({}), 100);
    expect(doubled).not.toContain('AutoSizeScale');
    expect(doubled).toContain('"Width":200,"Height":100');
    // Moving the corner nowhere changes no scale, so one the file writes stays.
    expect(exported(image({ AutoSizeScale: 1 }), 0)).toContain('"AutoSizeScale":1');
  });

  it('keeps the scale the file writes when the resize only moves the image', () => {
    const among = [rectangle(0, 0, 100, 100), image({ Left: 150, AutoSizeScale: 1 })];
    const plan = planFor(['0', '1'], among);
    // Wider only: the image keeps its size.
    const result = resize(
      plan,
      handle('e'),
      { x: 200, y: 0 },
      { keepRatio: false, fromCentre: false },
    );
    const moved = itemsOf(resizeItems(packageOf(...among), 'Test.djson', 0, plan, result))[1];
    expect(moved?.props).not.toMatchObject({ Left: 150 });
    expect(moved?.props).toMatchObject({ AutoSizeScale: 1 });
  });

  it('fits in the box it would have among several items', () => {
    const among = [image({}), rectangle(110, 60, 100, 100)];
    // Wider only: the image keeps its size, and stays against the side that does not move.
    expect(dragged(among, 'e', 200, 0, {}, ['0', '1'])).toEqual([
      box(10, 10, 100, 50),
      box(160, 60, 200, 100),
    ]);
    expect(dragged(among, 'se', 200, 150, {}, ['0', '1'])[0]).toEqual(box(10, 10, 200, 100));
  });

  it('has no handles when it is not loaded', () => {
    const missing = () => ({ box: box(10, 10, 100, 50), turn: UPRIGHT, imageKnown: false });
    expect(planResize(items, ['0'], missing, true)).toBeNull();
  });
});

describe('blocked values', () => {
  const all = names(HANDLES);
  const handlesOf = (items: Item[], paths = ['0'], live = true) => {
    const plan = planResize(items, paths, drawnIn(items), live);
    return plan === null ? [] : names(resizeHandles(plan));
  };
  const free = rectangle(0, 0, 100, 100);

  it('hides the handles that need a value a formula sets, in live mode only', () => {
    const width = [rectangle(0, 0, 100, 100, formula('Width'))];
    expect(handlesOf(width)).toEqual(['n', 's']);
    expect(handlesOf(width, ['0'], false)).toEqual(all);
    const left = [rectangle(0, 0, 100, 100, formula('Left'))];
    expect(handlesOf(left)).toEqual(['n', 'ne', 'e', 'se', 's']);
    // Turned by 30°, every side but none of the corners it starts from stays without moving Left.
    const turned = [rectangle(0, 0, 100, 100, { ...formula('Left'), Rotation: 30 })];
    expect(handlesOf(turned)).toEqual([]);
  });

  it('hides all of them for a lock, also a container’s or one in a layer', () => {
    const locked = rectangle(0, 0, 100, 100, { IsFreezed: true });
    expect(handlesOf([locked])).toEqual([]);
    expect(handlesOf([group({ IsFreezed: true }, free)], ['0.0'])).toEqual([]);
    expect(handlesOf([layer(free, locked)])).toEqual([]);
    // A group's own box can change around a locked child.
    expect(handlesOf([group({}, locked)])).toEqual(all);
  });

  it('hides the directions a group’s layout sets', () => {
    const stack = group({ ChildsPositioning: 1, ChildAlignmentHorizontal: 4 }, free);
    expect(handlesOf([stack], ['0.0'])).toEqual(['s']);
    const fill = group({ ChildsPositioning: 3 }, free);
    expect(handlesOf([fill], ['0.0'])).toEqual([]);
    const row = group({ ChildsPositioning: 2 }, free);
    // Stacked in a row, only Left is set.
    expect(handlesOf([row], ['0.0'])).toEqual(['n', 'ne', 'e', 'se', 's']);
  });

  it('hides the directions in which a group places the item by its size', () => {
    // Stacked vertically and centred across: a wider item would grow to both sides.
    const centred = group({ ChildsPositioning: 1, ChildAlignmentHorizontal: 2 }, free);
    expect(handlesOf([centred], ['0.0'])).toEqual(['s']);
    // Stacked against the bottom: a higher item would grow upwards.
    const bottom = group({ ChildsPositioning: 1, ChildsPositioningAlignment: 2 }, free);
    expect(handlesOf([bottom], ['0.0'])).toEqual(['e', 'w']);
    // Against the left is where it stays anyway.
    const left = group({ ChildsPositioning: 1, ChildAlignmentHorizontal: 1 }, free);
    expect(handlesOf([left], ['0.0'])).toEqual(['e', 'se', 's']);
  });

  it('gives no handles to a widget with automatic size, and all to an unsupported item', () => {
    const widget = (AutoSize: boolean): Item => ({
      kind: 'WidgetItem',
      props: {
        $type: `${TYPE}WidgetItem, SimHub.Plugins`,
        Left: 0,
        Top: 0,
        Width: 9,
        Height: 9,
        AutoSize,
      },
    });
    const dial: Item = {
      kind: 'Opaque',
      props: {
        $type: `${TYPE}DialGaugeItem, SimHub.Plugins`,
        Left: 0,
        Top: 0,
        Width: 9,
        Height: 9,
      },
    };
    expect(handlesOf([widget(true)])).toEqual([]);
    expect(handlesOf([widget(false)])).toEqual(all);
    expect(handlesOf([dial])).toEqual(all);
    expect(handlesOf([free, widget(true)], ['0', '1'])).toEqual([]);
  });

  it('blocks several items for one of them', () => {
    const bound = rectangle(200, 0, 100, 100, formula('Width'));
    expect(handlesOf([free, bound], ['0', '1'])).toEqual(['n', 's']);
  });

  it('drops a modifier that needs a blocked value', () => {
    const items = [rectangle(0, 0, 100, 100, formula('Left', 'Height'))];
    const plan = planFor(['0'], items);
    const result = resize(
      plan,
      handle('e'),
      { x: 10, y: 0 },
      { keepRatio: true, fromCentre: true },
    );
    expect(result.applied).toEqual({ keepRatio: false, fromCentre: false });
    expect(result.items[0]?.box).toEqual(box(0, 0, 110, 100));
  });
});
