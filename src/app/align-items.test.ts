import { describe, expect, it } from 'vitest';
import { itemAtPath } from '../model/containers';
import type { DashboardPackage, Item } from '../model/dashboard';
import { itemOutlines, outlineCorners } from '../renderer/item-outlines';
import { arrange, withShifts, type Arrangement, type Arranging } from './align-items';

const TYPE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.';
const BASE = { width: 800, height: 480 };
const SCREEN = { fileName: 'Test.djson', screenIndex: 0 };

type Props = Record<string, unknown>;

const rectangle = (
  Left: number,
  Top: number,
  Width: number,
  Height: number,
  props: Props = {},
): Item => ({
  kind: 'RectangleItem',
  props: {
    $type: `${TYPE}RectangleItem, SimHub.Plugins`,
    Left,
    Top,
    Width,
    Height,
    ...props,
  },
});
const layer = (Childrens: Item[], props: Props = {}): Item => ({
  kind: 'Layer',
  props: { $type: `${TYPE}Layer, SimHub.Plugins`, ...props, Childrens },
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
const formula = (key: 'Left' | 'Top') => ({
  Bindings: { [key]: { kind: 'Formula', props: { Mode: 2, Formula: { Expression: '1' } } } },
});

const outlinesOf = (Items: Item[]) =>
  itemOutlines(
    BASE,
    { Items },
    { images: new Map(), widgets: new Map(), widgetScreens: new Map(), layerCopies: new Map() },
  );

function arranging(items: Item[], paths: string[], live = true, drawn = items): Arranging {
  return { items, drawn, outlines: outlinesOf(drawn), base: BASE, paths, live };
}

function packageOf(Items: Item[]): DashboardPackage {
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

/** The items after the arrangement; fails on a refusal. */
function after(items: Item[], paths: string[], arrangement: Arrangement, live = true): Item[] {
  const input = arranging(items, paths, live);
  const result = arrange(input, arrangement);
  if ('refusal' in result) throw new Error(result.refusal);
  const changed = withShifts(packageOf(items), SCREEN, input, result.moves);
  return changed.main.dashboard.Screens?.[0]?.Items ?? [];
}

function positions(items: Item[], ...paths: string[]) {
  return paths.map((path) => {
    const props: Props = { ...itemAtPath(items, path)?.props };
    return [props['Left'], props['Top']];
  });
}

const refusal = (items: Item[], paths: string[], arrangement: Arrangement, live = true) => {
  const result = arrange(arranging(items, paths, live), arrangement);
  return 'refusal' in result ? result.refusal : null;
};

const ALL: Arrangement[] = [
  'left',
  'centre',
  'right',
  'top',
  'middle',
  'bottom',
  'horizontally',
  'vertically',
];

describe('aligning plain items', () => {
  const items = [
    rectangle(10, 20, 40, 30),
    rectangle(100, 50, 20, 20),
    rectangle(205, 200, 10, 60),
  ];
  const three = ['0', '1', '2'];

  it.each<[Arrangement, number[][]]>([
    [
      'left',
      [
        [10, 20],
        [10, 50],
        [10, 200],
      ],
    ],
    [
      'centre',
      [
        [92, 20],
        [102, 50],
        [107, 200],
      ],
    ],
    [
      'right',
      [
        [175, 20],
        [195, 50],
        [205, 200],
      ],
    ],
    [
      'top',
      [
        [10, 20],
        [100, 20],
        [205, 20],
      ],
    ],
    [
      'middle',
      [
        [10, 125],
        [100, 130],
        [205, 110],
      ],
    ],
    [
      'bottom',
      [
        [10, 230],
        [100, 240],
        [205, 200],
      ],
    ],
  ])('%s uses the common outline', (arrangement, expected) => {
    expect(positions(after(items, three, arrangement), ...three)).toEqual(expected);
  });

  it.each<[Arrangement, number[]]>([
    ['left', [0, 20]],
    ['centre', [380, 20]],
    ['right', [760, 20]],
    ['top', [10, 0]],
    ['middle', [10, 225]],
    ['bottom', [10, 450]],
  ])('%s puts one item on the screen', (arrangement, expected) => {
    expect(positions(after(items, ['0'], arrangement), '0')).toEqual([expected]);
  });

  it('writes nothing when the items are in line already', () => {
    const aligned = after(items, three, 'left');
    const input = arranging(aligned, three);
    expect(arrange(input, 'left')).toEqual({ moves: [] });
    const unchanged = packageOf(aligned);
    expect(withShifts(unchanged, SCREEN, input, [])).toBe(unchanged);
    // The item that set the line is the same object.
    expect(after(items, three, 'left')[0]).toBe(items[0]);
  });
});

describe('rotated and layered items', () => {
  it('counts a rotated item by its surrounding box', () => {
    // Turned by 90°, 40 × 20 at 100, 100 covers 20 × 40 at 110, 90.
    const items = [rectangle(10, 10, 10, 10), rectangle(100, 100, 40, 20, { Rotation: 90 })];
    expect(positions(after(items, ['0', '1'], 'left'), '1')).toEqual([[0, 100]]);
    expect(positions(after(items, ['0', '1'], 'top'), '1')).toEqual([[100, 20]]);
    expect(positions(after(items, ['1'], 'right'), '1')).toEqual([[770, 100]]);
  });

  it('ends an obliquely turned item within a pixel of the line', () => {
    const items = [rectangle(10, 10, 10, 10), rectangle(100, 100, 30, 30, { Rotation: 45 })];
    const moved = after(items, ['0', '1'], 'left');
    const turned = outlinesOf(moved).find(({ path }) => path === '1');
    if (turned === undefined) throw new Error('No outline');
    const left = Math.min(...outlineCorners(turned).map(({ x }) => x));
    expect(Math.abs(left - 10)).toBeLessThanOrEqual(0.5);
  });

  it('counts a layer by the outline of its contents, without its copies', () => {
    const items = [
      rectangle(20, 10, 20, 20),
      layer([rectangle(50, 50, 10, 10), rectangle(80, 70, 10, 10)], {
        Repetitions: 1,
        RepeatLeftOffset: -45,
      }),
    ];
    const moved = after(items, ['0', '1'], 'left');
    expect(positions(moved, '0', '1.0', '1.1')).toEqual([
      [20, 10],
      [20, 50],
      [50, 70],
    ]);
    // The layer is 40 × 30 at 50, 50.
    expect(positions(after(items, ['1'], 'right'), '1.0', '1.1')).toEqual([
      [760, 50],
      [790, 70],
    ]);
  });

  it('aligns in the axes of the group the items are in', () => {
    const items = [group({ Rotation: 90 }, rectangle(10, 10, 20, 20), rectangle(50, 80, 20, 20))];
    expect(positions(after(items, ['0.0', '0.1'], 'left'), '0.0', '0.1')).toEqual([
      [10, 10],
      [10, 80],
    ]);
  });

  it('puts one item inside its group, clear of border and padding, through layers', () => {
    const inGroup = group(
      {
        BorderStyle: { BorderLeft: 4, BorderTop: 6, BorderRight: 8 },
        GroupPadding: { PaddingLeft: 10, PaddingTop: 2, PaddingBottom: 12 },
      },
      layer([rectangle(50, 50, 20, 20)]),
    );
    const at = (arrangement: Arrangement) =>
      positions(after([inGroup], ['0.0.0'], arrangement), '0.0.0')[0];
    expect(at('left')).toEqual([10, 50]);
    expect(at('top')).toEqual([50, 6]);
    expect(at('right')).toEqual([172, 50]);
    expect(at('bottom')).toEqual([50, 168]);
  });

  it('puts one item of a button inside the button', () => {
    const settings: Props = {
      Left: 100,
      Top: 100,
      Width: 200,
      Height: 200,
      BorderStyle: { BorderRight: 8 },
    };
    const $type = `${TYPE}ButtonItem, SimHub.Plugins`;
    const Childrens = [rectangle(50, 50, 20, 20)];
    const items: Item[] = [{ kind: 'ButtonItem', props: { $type, ...settings, Childrens } }];
    expect(positions(after(items, ['0.0'], 'right'), '0.0')).toEqual([[172, 50]]);
  });

  it('puts one item of a layer on the screen', () => {
    const items = [layer([rectangle(50, 50, 20, 20), rectangle(90, 90, 20, 20)])];
    expect(positions(after(items, ['0.0'], 'right'), '0.0', '0.1')).toEqual([
      [780, 50],
      [90, 90],
    ]);
  });
});

describe('distributing', () => {
  const lefts = (items: Item[]) => positions(items, '0', '1', '2', '3').map(([left]) => left);
  const uneven = [0, 12, 50, 101].map((left) => rectangle(left, left, 10, 10));

  it('makes uneven gaps equal, the first ones taking the pixels left over', () => {
    // 71 pixels of gaps: 24, 24, 23.
    expect(lefts(after(uneven, ['0', '1', '2', '3'], 'horizontally'))).toEqual([0, 34, 68, 101]);
    const down = after(uneven, ['0', '1', '2', '3'], 'vertically');
    expect(positions(down, '0', '1', '2', '3')).toEqual([
      [0, 0],
      [12, 34],
      [50, 68],
      [101, 101],
    ]);
  });

  it('goes by position, not by the order of selection or of the file', () => {
    const items = [101, 50, 0, 12].map((left) => rectangle(left, 0, 10, 10));
    expect(lefts(after(items, ['1', '3', '0', '2'], 'horizontally'))).toEqual([101, 68, 0, 34]);
  });

  it('gives overlapping items equal negative gaps', () => {
    const items = [0, 10, 40].map((left) => rectangle(left, 0, 50, 10));
    const moved = after(items, ['0', '1', '2'], 'horizontally');
    expect(positions(moved, '0', '1', '2').map(([left]) => left)).toEqual([0, 20, 40]);
  });

  it.each<[string, [number, number][], number[]]>([
    [
      'the ones between change order',
      [
        [0, 10],
        [20, 2],
        [30, 4],
        [10, 90],
        [90, 10],
      ],
      [0, 6, 4, 4, 90],
    ],
    [
      'one between ends after the last',
      [
        [7, 9],
        [3, 9],
        [2, 26],
      ],
      [7, 13, 2],
    ],
    [
      'one between starts before the first',
      [
        [8, 78],
        [1, 84],
        [1, 4],
      ],
      [8, -35, 1],
    ],
  ])('changes nothing the second time when %s', (_, sizes, expected) => {
    const items = sizes.map(([left, width]) => rectangle(left, 0, width, 10));
    const paths = items.map((_, i) => String(i));
    const once = after(items, paths, 'horizontally');
    expect(positions(once, ...paths).map(([left]) => left)).toEqual(expected);
    expect(arrange(arranging(once, paths), 'horizontally')).toEqual({ moves: [] });
  });

  it('makes unequal gaps equal when the middle one is halfway between the ends of the outline', () => {
    // Gaps of 30 and 10; from back to front, both steps are 50 back.
    const items = [rectangle(0, 0, 10, 10), rectangle(40, 0, 10, 10), rectangle(60, 0, 30, 10)];
    const moved = after(items, ['0', '1', '2'], 'horizontally');
    expect(positions(moved, '0', '1', '2').map(([left]) => left)).toEqual([0, 30, 60]);
  });

  it('keeps the items that make the outline, rotated and layered ones by their boxes', () => {
    const items = [
      // 10 × 40 at 15, -15.
      rectangle(0, 0, 40, 10, { Rotation: 90 }),
      layer([rectangle(30, 0, 5, 5), rectangle(45, 0, 5, 5)]),
      rectangle(100, 0, 10, 10),
    ];
    // From 25 to 100, 20 wide: 27.5 on both sides, the layer from 52.5.
    expect(positions(after(items, ['0', '1', '2'], 'horizontally'), '0', '1.0', '2')).toEqual([
      [0, 0],
      [53, 0],
      [100, 0],
    ]);
  });

  it('keeps the item that ends last, also when another one starts later', () => {
    const items = [rectangle(0, 0, 10, 10), rectangle(50, 0, 100, 10), rectangle(100, 0, 10, 10)];
    // From 10 to 50, 10 wide: 15 on both sides.
    const moved = after(items, ['0', '1', '2'], 'horizontally');
    expect(positions(moved, '0', '1', '2').map(([left]) => left)).toEqual([0, 50, 25]);
  });

  it('needs three items', () => {
    expect(refusal(uneven, ['0', '1'], 'horizontally')).toBe('Distributing needs three items.');
    expect(refusal(uneven, ['0'], 'vertically')).toBe('Distributing needs three items.');
  });
});

describe('a blocked item', () => {
  const free = rectangle(0, 0, 10, 10, { Name: 'free' });

  it('is refused for its formula in live mode only', () => {
    const items = [free, rectangle(50, 50, 10, 10, { Name: 'bound', ...formula('Left') })];
    expect(refusal(items, ['0', '1'], 'left')).toBe(
      '“bound”: A formula sets Left, so moving cannot change it.',
    );
    expect(refusal(items, ['0', '1'], 'top')).toBeNull();
    expect(positions(after(items, ['0', '1'], 'left', false), '1')).toEqual([[0, 50]]);
  });

  it('does not block when it needs no move', () => {
    const items = [free, rectangle(50, 50, 10, 10, { IsFreezed: true })];
    // The locked one is the rightmost and the lowest.
    expect(positions(after(items, ['0', '1'], 'right'), '0', '1')).toEqual([
      [50, 0],
      [50, 50],
    ]);
    expect(refusal(items, ['0', '1'], 'left')).toContain('It is locked');
  });

  it('counts how many more are blocked', () => {
    const locked = rectangle(50, 0, 10, 10, { Name: 'a', IsFreezed: true });
    expect(refusal([free, locked, locked], ['0', '1', '2'], 'left')).toBe(
      "“a”: It is locked, by its own padlock or a container's, so it cannot be moved. 1 more item is blocked too.",
    );
  });

  it('is refused for the group that lines it up, only in the directions the group sets', () => {
    const stack = group(
      { ChildsPositioning: 1, Name: 'stack' },
      rectangle(10, 0, 20, 20, { Name: 'one' }),
      rectangle(30, 0, 20, 20, { Name: 'two' }),
    );
    expect(refusal([stack], ['0.0', '0.1'], 'top')).toContain(
      'The group “stack” lines this item up',
    );
    expect(positions(after([stack], ['0.0', '0.1'], 'left'), '0.0', '0.1')).toEqual([
      [10, 0],
      [10, 0],
    ]);
  });

  it('can be in a layer', () => {
    const items = [
      free,
      layer([rectangle(50, 50, 10, 10), rectangle(70, 70, 10, 10, { IsFreezed: true })]),
    ];
    expect(refusal(items, ['0', '1'], 'left')).toContain('It is locked');
  });

  it('blocks distributing when it is between the outer ones', () => {
    const items = [
      free,
      rectangle(12, 0, 10, 10, { Name: 'b', IsFreezed: true }),
      rectangle(90, 0, 10, 10),
    ];
    expect(refusal(items, ['0', '1', '2'], 'horizontally')).toContain('“b”: It is locked');
    expect(refusal(items, ['0', '1', '2'], 'vertically')).toBeNull();
  });
});

it('aligns what is drawn and writes the difference', () => {
  const items = [rectangle(10, 0, 10, 10), rectangle(100, 0, 10, 10, formula('Top'))];
  // The formula has the second one 30 lower, and its width computed as 20.
  const drawn = [items[0] ?? rectangle(0, 0, 0, 0), rectangle(100, 30, 20, 10)];
  const input = arranging(items, ['0', '1'], true, drawn);
  expect(arrange(input, 'right')).toEqual({
    moves: [{ path: '0', distance: { left: 100, top: 0 } }],
  });
});

it('changes nothing when arranged again, fractions and rotations included', () => {
  // A small fixed pseudo-random sequence.
  let seed = 7;
  const next = (range: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % range;
  };
  const paths = ['0', '1', '2', '3'];
  for (let round = 0; round < 200; round++) {
    // Far enough apart along the diagonal that distributing keeps their order.
    const items = paths.map((_, i) =>
      rectangle(i * 150 + next(20), i * 100 + next(20) + 0.5 * next(2), 10 + next(9), 10, {
        Rotation: round % 2 === 0 ? 0 : next(360),
      }),
    );
    for (const arrangement of ALL) {
      for (const selected of [paths, ['1']]) {
        if (selected.length === 1 && ALL.indexOf(arrangement) > 5) continue;
        const once = after(items, selected, arrangement);
        const again = arrange(arranging(once, selected), arrangement);
        expect(again, `${String(round)} ${arrangement}`).toEqual({ moves: [] });
      }
    }
  }
});
