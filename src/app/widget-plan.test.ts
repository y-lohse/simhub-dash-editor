import { loadImage, type Canvas, type Image } from '@napi-rs/canvas';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { double, type FormulaValue } from '../formula/values';
import { computeDashboardFrame } from '../live/compute-frame';
import { createLiveState } from '../live/live-state';
import { childItems, itemAtPath, SCREEN } from '../model/containers';
import {
  ITEM_ID,
  type DashboardFile,
  type DashboardPackage,
  type Item,
  type JsonObject,
  type WidgetItem,
} from '../model/dashboard';
import { readDashboardFolder } from '../model/dashboard-files';
import { withoutUnusedCopies } from '../model/edit-images';
import { parseDashboardFiles } from '../model/parse-package';
import { passedBy } from '../model/received-values';
import { selectionToWidget, selectionWidgetNameProblem } from '../model/selection-to-widget';
import { png } from '../model/test-fixtures/pictures';
import { fileIdentity } from '../model/file-identity';
import { loadDashboardImages } from '../renderer/images';
import { outlinesAndExtents } from '../renderer/item-outlines';
import { renderScreen, type ScreenAssets } from '../renderer/render-screen';
import { createTestSurface } from '../renderer/test-fixtures/create-test-surface';
import { withLiveFrame } from './live-screen-assets';
import { widgetPlan, type WidgetPlan } from './widget-plan';

const base = { width: 200, height: 120 };
const screen = { fileName: 'Test.djson', screenIndex: 0 };
const T = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;

const bind = (formulas: Record<string, string>): JsonObject =>
  Object.fromEntries(
    Object.entries(formulas).map(([key, Expression]) => [
      key,
      { Mode: 2, Formula: { Expression } },
    ]),
  );
const rect = (
  Name: string,
  [Left = 0, Top = 0, Width = 0, Height = 0]: number[],
  formulas: Record<string, string> = {},
  props: JsonObject = {},
): JsonObject => ({
  $type: T('RectangleItem'),
  Name,
  Visible: true,
  Left,
  Top,
  Width,
  Height,
  BackgroundColor: '#FFFF0000',
  Bindings: bind(formulas),
  ...props,
});
/** Drawn as nothing, so that formulas can place and size what is with it anywhere on the screen. */
const area = rect('area', [0, 0, base.width, base.height], {}, { BackgroundColor: '#00FFFFFF' });
const image = (Name: string, box: number[], formulas: Record<string, string>, Image = '') => ({
  ...rect(Name, box, formulas, { Image, AutoSize: false, BackgroundColor: '#00FFFFFF' }),
  $type: T('ImageItem'),
});
const group = (Name: string, box: number[], props: JsonObject, ...Childrens: JsonObject[]) => ({
  ...rect(Name, box, {}, { BackgroundColor: '#00FFFFFF', ...props }),
  $type: T('GroupItem'),
  Childrens,
});
const layer = (Name: string, props: JsonObject, ...Childrens: JsonObject[]) => ({
  $type: T('Layer'),
  Name,
  Visible: true,
  ...props,
  Childrens,
});
const widget = (Name: string, FileName: string, props: JsonObject = {}) => ({
  ...rect(Name, [0, 0, 20, 20], {}, { BackgroundColor: '#00FFFFFF' }),
  $type: T('WidgetItem'),
  FileName,
  AutoSize: true,
  InitialScreenIndex: 0,
  ...props,
});
const variable = (VariableName: string, Expression: string): JsonObject => ({
  VariableName,
  OverrideWithParentDashboardVariableWhenAvailable: true,
  ValueExpression: { Expression },
});
const passes = (...DashboardVariables: JsonObject[]): JsonObject => ({
  Variables: { DashboardVariables },
});

interface Source {
  items: JsonObject[];
  variables?: JsonObject[];
  widgets?: Record<string, JsonObject>;
  images?: Record<string, [number, number, number]>;
}

function open({ items, variables = [], widgets = {}, images = {} }: Source): DashboardPackage {
  const json = (Items: JsonObject[]) => ({
    BaseWidth: base.width,
    BaseHeight: base.height,
    BackgroundColor: '#FF202020',
    Screens: [{ Name: 'Main', BackgroundColor: '#00FFFFFF', Items }],
  });
  const pictures = Object.fromEntries(
    Object.entries(images).map(([name, colour]) => [`${name}.png`, png(4, 4, { rgb: colour })]),
  );
  const read = readDashboardFolder([
    {
      path: 'Test/Test.djson',
      bytes: strToU8(
        JSON.stringify({
          Variables: { DashboardVariables: variables },
          ...json(items),
          Images: Object.keys(images).map((Name) => ({
            Name,
            Extension: '.png',
            Width: 4,
            Height: 4,
          })),
        }),
      ),
    },
    { path: 'Test/Test.djson.ressources', bytes: zipSync(pictures) },
    ...Object.entries(widgets).map(([name, dashboard]) => ({
      path: `Test/${name}`,
      bytes: strToU8(JSON.stringify(dashboard)),
    })),
  ]);
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage;
}

const itemsOf = ({ dashboard }: DashboardFile): Item[] => dashboard.Screens?.[0]?.Items ?? [];

type Assets = ScreenAssets<Image | Canvas>;

async function assetsOf(dashboardPackage: DashboardPackage): Promise<Assets> {
  const loaded = await loadDashboardImages(dashboardPackage, (bytes) =>
    loadImage(Buffer.from(bytes)),
  );
  const imagesOf = (file: DashboardFile) => loaded.get(fileIdentity(file))?.images ?? new Map();
  return {
    fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
    images: imagesOf(dashboardPackage.main),
    widgetScreens: new Map(),
    layerCopies: new Map(),
    layerScreens: { below: [], above: [] },
    widgets: new Map(
      dashboardPackage.widgets.map((file) => [
        file.fileName.toLowerCase(),
        { dashboard: file.dashboard, images: imagesOf(file) },
      ]),
    ),
    createSurface: createTestSurface,
  };
}

const inputs = (n: number): ReadonlyMap<string, FormulaValue> =>
  new Map<string, FormulaValue>([
    ['DataCorePlugin.GameData.N', double(n)],
    ['DataCorePlugin.GameData.On', n % 2 === 1],
  ]);

/** What the dashboard shows on some frames, with other inputs and 100 ms between them. */
async function show(dashboardPackage: DashboardPackage) {
  const assets = await assetsOf(dashboardPackage);
  const state = createLiveState();
  const written = dashboardPackage.main.dashboard.Screens?.[0];
  if (written === undefined) throw new Error('No screen');
  const draw = (drawn: typeof written, with_: Assets) => {
    const { ctx } = createTestSurface(base.width, base.height);
    renderScreen(ctx, base, dashboardPackage.main.dashboard, drawn, with_);
    return Buffer.from(ctx.getImageData(0, 0, base.width, base.height).data);
  };
  const pictures = [draw(written, assets)];
  const problems: string[] = [];
  let shown: Parameters<typeof widgetPlan>[1] | null = null;
  for (const n of [1, 2, 3, 3, 4]) {
    const frame = computeDashboardFrame(
      dashboardPackage.main,
      dashboardPackage.widgets,
      'driving',
      null,
      { inputs: inputs(n), field: [], hardware: new Map() },
      { nowMs: 1000 + pictures.length * 100, random: () => 0.5 },
      state,
    );
    if (frame.live === null) throw new Error('No screen is shown');
    const live = withLiveFrame(assets, frame.live, frame.layers);
    pictures.push(draw(frame.live.screen, live));
    problems.push(...frame.live.problems.map(({ item, property }) => `${item} ${property}`));
    shown ??= {
      screen,
      base,
      current: true,
      items: itemsOf(dashboardPackage.main),
      ...outlinesAndExtents(base, frame.live.screen, live),
    };
  }
  if (shown === null) throw new Error('No frame');
  return { pictures, shown, problems };
}

function planned(result: ReturnType<typeof widgetPlan>): WidgetPlan {
  if ('refusal' in result) throw new Error(result.refusal);
  return result;
}

async function convert(source: Source, ...paths: string[]) {
  const before = open(source);
  const { pictures, shown } = await show(before);
  const plan = planned(widgetPlan(before, shown, paths));
  const { dashboardPackage: after, paths: added } = selectionToWidget(
    before,
    plan.selection,
    'New',
  );
  const file = after.widgets.find(({ fileName }) => fileName === 'New.djson');
  const item = itemAtPath(itemsOf(after.main), added[0] ?? SCREEN);
  if (file === undefined || item?.kind !== 'WidgetItem') throw new Error('No widget');
  const now = await show(after);
  return { before, after, plan, file, item, added, pictures, now };
}

const names = (items: readonly Item[]) => items.map((item) => item.props['Name']);
const passed = (item: WidgetItem) =>
  passedBy(item).map(({ VariableName, ValueExpression }) => [
    VariableName,
    ValueExpression?.Expression,
  ]);

/** `soft` is how much a pixel on an edge may differ. */
function expectSame(before: readonly Buffer[], after: readonly Buffer[], soft = 0) {
  const off = before.map((picture, i) => {
    const now = after[i];
    return now === undefined
      ? -1
      : picture.filter((byte, at) => Math.abs(byte - (now[at] ?? NaN)) > soft).length;
  });
  expect(off).toEqual(before.map(() => 0));
  // Only a few pixels may be softer: more of them would be a shift.
  const softer = before.map((picture, i) => {
    const pixels = new Set<number>();
    picture.forEach((byte, at) => {
      if (byte !== after[i]?.[at]) pixels.add(Math.floor(at / 4));
    });
    return pixels.size;
  });
  expect(Math.max(...softer)).toBeLessThanOrEqual(soft === 0 ? 0 : 70);
}

describe('nothing changes on screen, written and live', () => {
  const other = {
    BaseWidth: 20,
    BaseHeight: 20,
    BackgroundColor: '#FF00FF00',
    ...passes(variable('W', '3')),
    Screens: [
      { BackgroundColor: '#00FFFFFF', Items: [rect('r', [0, 0, 5, 9], { Width: '[variable.W]' })] },
    ],
  };
  const cases: [string, Source, string[]][] = [
    [
      'plain and turned items',
      {
        items: [
          rect('a', [10, 10, 30, 20]),
          rect('b', [50, 20, 40, 10], {}, { Rotation: 30, BackgroundColor: '#FF00FF00' }),
          rect('c', [30, 15, 40, 40], {}, { Opacity: 50 }),
        ],
      },
      ['0', '1', '2'],
    ],
    [
      'formulas that place items',
      {
        items: [
          rect('a', [10, 10, 30, 20], { Left: '10 + [N] * 2', Top: "'12'" }),
          rect('b', [5, 5, 90, 60], {}, { BackgroundColor: '#80FFFFFF' }),
          area,
        ],
      },
      ['0', '1', '2'],
    ],
    [
      'a formula that places an item of a layer',
      {
        items: [
          rect('b', [5, 5, 90, 60]),
          layer(
            'l',
            {},
            rect('a', [10, 10, 30, 20], { Left: '10 + [N] * 2' }, { BackgroundColor: '#FFFFFFFF' }),
          ),
        ],
      },
      ['0', '1'],
    ],
    [
      'hidden items a formula shows later',
      {
        items: [rect('a', [10, 10, 30, 20], { Visible: '[N] > 2' }), rect('b', [60, 60, 20, 20])],
      },
      ['0', '1'],
    ],
    [
      'items of a turned group with padding',
      {
        items: [
          group(
            'g',
            [50, 20, 100, 60],
            { Rotation: 25, GroupPadding: { PaddingLeft: 7 } },
            rect('a', [5, 5, 30, 20], { Width: '20 + [N]' }),
            rect('b', [50, 10, 20, 40], {}, { Rotation: 10 }),
          ),
        ],
      },
      ['0.0', '0.1'],
    ],
    [
      'a turned group and a layer whole',
      {
        items: [
          group('g', [50, 20, 60, 40], { Rotation: 25 }, rect('a', [5, 5, 30, 20])),
          layer('l', { Opacity: 60 }, rect('b', [20, 20, 60, 30]), rect('c', [40, 30, 60, 30])),
        ],
      },
      ['0', '1'],
    ],
    [
      'a repeated layer, with its copy numbers',
      {
        items: [
          layer(
            'rows',
            { Repetitions: 3, RepeatTopOffset: 25, RepeatLeftOffset: 5 },
            rect('a', [10, 10, 10, 20], { Width: 'repeatindex() * 10 + [N]' }),
          ),
          area,
        ],
      },
      ['0', '1'],
    ],
    [
      'variables, one by way of another, in every way of reading',
      {
        variables: [
          variable('Count', 'isnull([variable.Count], 0) + 1'),
          variable('Twice', '[variable.Count] * 2 + [N]'),
        ],
        items: [
          rect('a', [10, 10, 30, 20], { Width: '20 + [variable.twice]' }),
          rect('b', [60, 60, 20, 20], {
            Height: "prop('variable.Count') * 3",
            Left: "60 + prop([On] ? 'variable.Count' : 'variable.Twice')",
          }),
          area,
        ],
      },
      ['0', '1', '2'],
    ],
    [
      'the size and the name of the dashboard and its screen',
      {
        items: [
          rect('a', [10, 10, 30, 20], {
            Width: 'dashboardwidth() / 4 + [N]',
            Height: 'DashboardHeight ( ) / 3',
            BackgroundColor:
              "if(activescreenname() = 'Main' and rootdashboardscreenname() = 'Main', '#00ff00', '#0000ff')",
          }),
          area,
        ],
      },
      ['0', '1'],
    ],
    [
      'a value set before the widget',
      {
        items: [
          rect('sets', [150, 0, 10, 10], { Width: "setvalue('w', [N] * 4)" }),
          rect('a', [10, 10, 30, 20], { Width: "getvalue('w', 5) + 3" }),
          area,
        ],
      },
      ['1', '2'],
    ],
    [
      'values only the selection sets and reads',
      {
        items: [
          rect('sets', [150, 0, 10, 10], { Width: "setvalue('w', [N] * 4)" }),
          rect('a', [10, 10, 30, 20], { Width: "getvalue('w', 5) + 3" }),
          area,
        ],
      },
      ['0', '1', '2'],
    ],
    [
      'widgets among the items, with what they receive',
      {
        variables: [variable('V', '[N] * 3')],
        widgets: { 'Other.djson': other },
        items: [
          rect('a', [10, 10, 30, 20]),
          {
            ...widget(
              'w',
              'Other.djson',
              passes(variable('W', '[variable.V] + dashboardheight() / 60')),
            ),
            Left: 30,
          },
        ],
      },
      ['0', '1'],
    ],
    [
      'images, written, computed and by way of a variable',
      {
        images: {
          arrow: [255, 0, 0],
          gear1: [0, 255, 0],
          gear2: [0, 0, 255],
          gear3: [9, 9, 9],
          flag: [255, 255, 0],
        },
        variables: [variable('Pick', "if([On], 'flag', 'gear' + [N])")],
        items: [
          image('a', [0, 0, 20, 20], {}, 'arrow'),
          image('b', [30, 0, 20, 20], { Image: "'gear' + [N]" }),
          image('c', [60, 0, 20, 20], { Image: '[variable.Pick]' }),
        ],
      },
      ['0', '1', '2'],
    ],
    [
      'an unsupported item',
      {
        items: [
          { ...rect('chart', [20, 20, 60, 40]), $type: T('ChartItem') },
          rect('b', [70, 50, 20, 20]),
        ],
      },
      ['0', '1'],
    ],
  ];

  it.each(cases)('%s', async (title, source, paths) => {
    const { pictures, now, plan } = await convert(source, ...paths);
    // The pictures say something: they are not all the same.
    expect(pictures.length).toBe(6);
    // The widget's own edge runs along that of a turned item, and softens it.
    expectSame(pictures, now.pictures, title.startsWith('items of a turned group') ? 100 : 0);
    expect(plan.formulas).toEqual([]);
    expect(now.problems).toEqual([]);
  });
});

it('makes one widget of the size of what is drawn, transparent, where the frontmost item was', async () => {
  const { before, after, file, item, added, plan } = await convert(
    {
      items: [
        rect('a', [10.5, 10, 30, 20]),
        rect('between', [100, 100, 10, 10]),
        rect('b', [50, 20, 40, 10]),
        rect('front', [0, 0, 5, 5]),
      ],
    },
    '0',
    '2',
  );
  expect(names(itemsOf(after.main))).toEqual(['between', 'New', 'front']);
  expect(added).toEqual(['1']);
  expect(item.props).toMatchObject({
    Left: 10,
    Top: 10,
    Width: 80,
    Height: 20,
    AutoSize: true,
    FileName: 'New.djson',
    BackgroundColor: '#00FFFFFF',
  });
  expect(item.props).toHaveProperty('WidgetUniqueInstanceId');
  expect(item.props.Bindings).toBeUndefined();
  expect(file.dashboard).toMatchObject({
    BaseWidth: 80,
    BaseHeight: 20,
    BackgroundColor: '#00FFFFFF',
  });
  expect(file.dashboard.Variables).toBeUndefined();
  expect(file.dashboard.Screens?.[0]?.BackgroundColor).toBe('#00FFFFFF');
  expect(file.dashboard.Id).not.toBe(before.main.dashboard.Id);
  expect(itemsOf(file).map(({ props }) => props)).toMatchObject([
    { Name: 'a', Left: 0.5, Top: 0 },
    { Name: 'b', Left: 40, Top: 10 },
  ]);
  // They are the same items.
  expect(itemsOf(file).map((each) => each[ITEM_ID])).toEqual(
    [0, 2].map((i) => itemsOf(before.main)[i]?.[ITEM_ID]),
  );
  // What is between them overlaps none of them.
  expect(plan.changes).toEqual([]);
});

it('passes each variable once, as it is declared, and rewrites only what it has to', async () => {
  const { file, item } = await convert(
    {
      variables: [
        variable('Lap Time', '1'),
        variable('Unread', '2'),
        variable('DashboardWidth', '7'),
      ],
      items: [
        rect('a', [10, 10, 30, 20], {
          Width: '[variable.lap time]+[variable.LAP TIME]',
          Height: '  [N] +\r\n 3',
          Opacity: '[variable.Nope]',
        }),
        rect('b', [10, 10, 30, 20], {
          Width: 'dashboardwidth( ) -dashboardwidth()',
          Height: '[variable.DashboardWidth]',
          Visible: "activescreenname() = '[variable.Unread]'",
        }),
      ],
    },
    '0',
    '1',
  );
  expect(passed(item)).toEqual([
    ['Lap Time', '[variable.Lap Time]'],
    ['Nope', '[variable.Nope]'],
    ['DashboardWidth', '[variable.DashboardWidth]'],
    ['DashboardWidth2', 'dashboardwidth()'],
    ['ActiveScreenName', 'activescreenname()'],
  ]);
  expect(file.dashboard.Variables?.DashboardVariables).toMatchObject(
    passed(item).map(([VariableName]) => ({
      VariableName,
      OverrideWithParentDashboardVariableWhenAvailable: true,
      ValueExpression: { Expression: '' },
    })),
  );
  const formulas = itemsOf(file).map(({ props }) => props['Bindings']);
  expect(formulas).toMatchObject([
    {
      Width: { props: { Formula: { Expression: '[variable.lap time]+[variable.LAP TIME]' } } },
      Height: { props: { Formula: { Expression: '  [N] +\r\n 3' } } },
    },
    {
      Width: {
        props: {
          Formula: { Expression: '[variable.DashboardWidth2] -[variable.DashboardWidth2]' },
        },
      },
      Visible: {
        props: { Formula: { Expression: "[variable.ActiveScreenName] = '[variable.Unread]'" } },
      },
    },
  ]);
});

it('leaves formulas in the order of keys and all else of an item as they were', async () => {
  const { before, file } = await convert(
    {
      items: [
        rect(
          'a',
          [0, 0, 30, 20],
          { Width: '[N]', Height: 'dashboardheight()' },
          { Odd: { b: 1, a: [] } },
        ),
      ],
    },
    '0',
  );
  const written = JSON.stringify(itemsOf(before.main)[0]);
  expect(JSON.stringify(itemsOf(file)[0])).toBe(
    written.replace('dashboardheight()', '[variable.DashboardHeight]'),
  );
});

describe('copy numbers', () => {
  const rows = (formula: string, ...inner: JsonObject[]) =>
    layer(
      'outer',
      { Repetitions: 1, RepeatTopOffset: 60 },
      layer(
        'rows',
        { Repetitions: 2, RepeatTopOffset: 20 },
        rect('a', [10, 10, 30, 10], { Width: formula }),
        ...inner,
      ),
    );

  it('passes that of a layer around the items, which keep the picture of the first copy', async () => {
    const { item, file, plan, pictures, now } = await convert(
      { items: [rows('repeatindex() * 30 + repeatindex(1) * 5 + [N]')] },
      '0.0.0',
    );
    expect(passed(item)).toEqual([
      ['RepeatIndex1', 'repeatindex(1)'],
      ['RepeatIndex', 'repeatindex()'],
    ]);
    expect(itemsOf(file)[0]?.props['Bindings']).toMatchObject({
      Width: {
        props: {
          Formula: {
            Expression: '[variable.RepeatIndex] * 30 + [variable.RepeatIndex1] * 5 + [N]',
          },
        },
      },
    });
    const first = (all: readonly Buffer[]) =>
      all.map((picture) => picture.subarray(0, base.width * 4 * 29));
    expectSame(first(pictures), first(now.pictures));
    expect(now.problems).toEqual([]);
    expect(plan.changes).toEqual([
      expect.stringContaining('The other copies of “outer” will lack these items.'),
      expect.stringContaining('The other copies of “rows” will lack these items.'),
      expect.stringContaining('Formulas place or size “a”.'),
    ]);
  });

  it('keeps that of a layer that goes along, and counts from there', async () => {
    const cells = layer(
      'cells',
      { Repetitions: 1, RepeatLeftOffset: 40, RepeatTopOffset: 0 },
      rect('c', [10, 10, 30, 10], { Height: 'repeatindex()*3 + repeatindex(1) + repeatindex(9)' }),
    );
    const { file, item } = await convert({ items: [rows('1', cells)] }, '0.0.1');
    expect(passed(item)).toEqual([['RepeatIndex', 'repeatindex()']]);
    const [inner] = itemsOf(file);
    expect(inner === undefined ? null : childItems(inner)[0]?.props['Bindings']).toMatchObject({
      Height: {
        props: {
          Formula: { Expression: 'repeatindex()*3 + [variable.RepeatIndex] + repeatindex(9)' },
        },
      },
    });
  });

  it('does not count a plain layer, which has no copies of its own', async () => {
    const inner = layer('inner', {}, rect('c', [10, 10, 30, 10], { Height: 'repeatindex() * 4' }));
    const { item } = await convert({ items: [rows('1', inner)] }, '0.0.1');
    expect(passed(item)).toEqual([['RepeatIndex', 'repeatindex()']]);
  });

  it('has nothing to say of a layer repeated by a formula when none is around it', async () => {
    const alone = {
      ...layer(
        'l',
        { RepeatTopOffset: 20 },
        rect('c', [10, 10, 30, 10], { Width: 'repeatindex() * 9' }),
      ),
      Bindings: bind({ Repetitions: '[N]' }),
    };
    const { plan, item, pictures, now } = await convert({ items: [alone, area] }, '0', '1');
    expect(plan.formulas).toEqual([]);
    expect(passed(item)).toEqual([]);
    expectSame(pictures, now.pictures);
  });

  it('says when the layer meant is not known', async () => {
    const cells = {
      ...layer('cells', {}, rect('c', [10, 10, 30, 10], { Height: 'repeatindex()' })),
      Bindings: bind({ Repetitions: '[N] - 1' }),
    };
    const { plan } = await convert({ items: [rows('1', cells)] }, '0.0.1');
    expect(plan.formulas).toEqual([
      {
        place: '“c” › Height',
        reason: 'it reads the copy number of a layer that is not known beforehand',
      },
    ]);
  });
});

it('lists the formulas it cannot read or keep right, and leaves them alone', async () => {
  const js: JsonObject = {
    Bindings: { Width: { Mode: 2, Formula: { Expression: 'return $prop("x")', Interpreter: 1 } } },
  };
  const { plan, file } = await convert(
    {
      variables: [variable('Row1', '1'), variable('Js', '1')],
      items: [
        rect('script', [0, 0, 10, 10], {}, js),
        rect('broken', [0, 0, 10, 10], { Width: '1 +' }),
        rect('computed', [0, 0, 10, 10], {
          Width: "prop('variable.Row' + 1)",
          Height: "prop('Gear' + 1)",
        }),
        rect('reads', [0, 0, 10, 10], {
          Width: "getvalue('late', 1)",
          Height: "getvalue('own', 1)",
        }),
        rect('between', [100, 0, 10, 10], { Width: "setvalue('late', 5)" }),
        rect(
          'sets',
          [0, 0, 10, 10],
          {},
          {
            BorderStyle: {
              Bindings: bind({ BorderTop: "setvalue('out', 1)", BorderLeft: "setvalue('own', 1)" }),
            },
          },
        ),
        rect('outside', [100, 0, 10, 10], { Width: "getvalue('out', 1)" }),
      ],
    },
    '0',
    '1',
    '2',
    '3',
    '5',
  );
  expect(plan.formulas.map(({ place }) => place)).toEqual([
    '“script” › Width',
    '“broken” › Width',
    '“computed” › Width',
    '“reads” › Width',
    '“sets” › BorderStyle.BorderTop',
  ]);
  expect(JSON.stringify(itemsOf(file))).toContain("prop('variable.Row' + 1)");
});

describe('what is said beforehand', () => {
  const planOf = async (items: JsonObject[], ...paths: string[]) => {
    const dashboardPackage = open({ items });
    return widgetPlan(dashboardPackage, (await show(dashboardPackage)).shown, paths);
  };

  it('an item between them that overlaps one behind it goes behind', async () => {
    const plan = planned(
      await planOf(
        [
          rect('a', [10, 10, 30, 20]),
          rect('over', [30, 20, 30, 20]),
          rect('beside', [41, 10, 10, 9]),
          rect('b', [35, 25, 10, 10]),
        ],
        '0',
        '3',
      ),
    );
    expect(plan.changes).toEqual(['“over” is between these items and will be behind all of them.']);
  });

  it('locked items stay, and only locked ones make no widget', async () => {
    const items = [
      rect('a', [10, 10, 30, 20]),
      rect('held', [60, 60, 30, 20], {}, { IsFreezed: true }),
    ];
    const plan = planned(await planOf(items, '0', '1'));
    expect(plan.selection.moved.map(({ path }) => path)).toEqual(['0']);
    expect(plan.changes).toEqual(['Locked items cannot be moved out of their container.']);
    expect(await planOf(items, '1')).toEqual({
      refusal: 'Locked items cannot be moved out of their container.',
    });
  });

  it('a group that lines up its items places the widget as one of them', async () => {
    const plan = planned(
      await planOf(
        [
          group(
            'stack',
            [10, 10, 100, 100],
            { ChildsPositioning: 1 },
            rect('a', [0, 0, 20, 20]),
            rect('b', [0, 0, 20, 20]),
          ),
        ],
        '0.1',
      ),
    );
    expect(plan.selection.box).toEqual({ left: 0, top: 20, width: 20, height: 20 });
    expect(plan.changes).toEqual([
      'The group “stack” lines up its items, so they may not be where they were.',
    ]);
  });

  it('items without a size, or of too large a one, make no widget', async () => {
    expect(await planOf([layer('empty', {})], '0')).toEqual({
      refusal: 'These items are not drawn, so a widget of them would have no size.',
    });
    expect(await planOf([rect('a', [0, 0, 9000, 10])], '0')).toEqual({
      refusal: 'These items reach over more than 8192 pixels, the most a widget can have.',
    });
  });
});

it('takes images along for export, and only those', async () => {
  const { after } = await convert(
    {
      images: { arrow: [255, 0, 0], gear1: [0, 255, 0], gear2: [0, 0, 255], unused: [0, 0, 0] },
      items: [
        image('a', [0, 0, 20, 20], {}, 'arrow'),
        image('b', [30, 0, 20, 20], { Image: "'gear' + [N]" }),
      ],
    },
    '0',
    '1',
  );
  const file = withoutUnusedCopies(after).widgets[0];
  expect(file?.dashboard.Images?.map(({ Name }) => Name)).toEqual(['arrow', 'gear1', 'gear2']);
  expect(file?.images?.map(({ path }) => path)).toEqual(['arrow.png', 'gear1.png', 'gear2.png']);
  expect(after.main.dashboard.Images?.length).toBe(4);
});

it('refuses a name that is taken, or that items ask for', () => {
  const dashboardPackage = open({
    items: [widget('w', 'Lost.djson')],
    widgets: { 'Other.djson': { BaseWidth: 1, BaseHeight: 1, Screens: [{ Items: [] }] } },
  });
  const problem = (name: string) => selectionWidgetNameProblem(dashboardPackage, name);
  expect(problem('other')).toContain('already a widget');
  expect(problem('LOST')).toContain('already ask for a missing widget');
  expect(problem('test')).toContain('is the dashboard itself');
  expect(problem('Fine')).toBeNull();
});

it('passes on what a widget received, declared or not, and its own size', () => {
  const dashboardPackage = open({
    items: [widget('w', 'Other.djson', passes(variable('Given', '4'), variable('Own', '5')))],
    widgets: {
      'Other.djson': {
        BaseWidth: 50,
        BaseHeight: 40,
        ...passes(variable('Own', '1')),
        Screens: [
          {
            Items: [
              rect('r', [0, 0, 5, 9], {
                Width: '[variable.given]+[variable.own]+dashboardwidth()',
              }),
            ],
          },
        ],
      },
    },
  });
  const inner = dashboardPackage.widgets[0];
  const [item] = inner === undefined ? [] : itemsOf(inner);
  if (item === undefined) throw new Error('No item');
  const { dashboardPackage: after } = selectionToWidget(
    dashboardPackage,
    {
      screen: { fileName: 'Other.djson', screenIndex: 0 },
      moved: [{ path: '0', item }],
      box: { left: 0, top: 0, width: 5, height: 9 },
      placedAsBefore: false,
    },
    'New',
  );
  expect(after.main).toBe(dashboardPackage.main);
  const other = after.widgets.find(({ fileName }) => fileName === 'Other.djson');
  const [made] = other === undefined ? [] : itemsOf(other);
  expect(made?.kind === 'WidgetItem' ? passed(made) : null).toEqual([
    ['Own', '[variable.Own]'],
    ['Given', '[variable.Given]'],
    ['DashboardWidth', 'dashboardwidth()'],
  ]);
});

it('lists a stored value that is set both in the widget and outside', async () => {
  const { plan, item } = await convert(
    {
      items: [
        rect('outside', [100, 0, 10, 10], { Width: "setvalue('both', 1)" }),
        rect('sets', [0, 0, 10, 10], { Width: "setvalue('both', 2)" }),
        rect('reads', [0, 0, 10, 10], { Width: "getvalue('both', 3)" }),
      ],
    },
    '1',
    '2',
  );
  expect(plan.formulas.map(({ place }) => place)).toEqual(['“reads” › Width']);
  expect(passed(item)).toEqual([]);
});
