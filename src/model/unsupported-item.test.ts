import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Dashboard, DashboardPackage, Item } from './dashboard';
import { updateItem } from './edit-dashboard';
import { serializeDjson } from './export-djson';
import { UPRIGHT } from './geometry';
import { setItemLocks } from './item-lock';
import { withSetting } from './item-settings';
import { hasFormula, moveItems, planMove } from './move-items';
import { parseDjson } from './parse-djson';
import { planResize, resize, resizeItems, resizeHandles, whyNotResizable } from './resize-items';

const CHART = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.ChartItem, SimHub.Plugins';

/** A chart with `keys` between its `$type` and its unknown values, in a dashboard's text. */
const djson = (keys: string) =>
  `{"Screens":[{"Items":[{"$type":"${CHART}",${keys},"Series":{"Points":[1,2.5],"Left":7},"Tail":null}]}]}`;

const BOX = '"Name":"chart","Width":100,"Left":10,"Height":50,"Top":20';

function read(text: string): { dashboardPackage: DashboardPackage; items: Item[] } {
  const parsed = parseDjson(strToU8(text), 'Test.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const dashboard: Dashboard = parsed.value;
  return {
    dashboardPackage: {
      folderName: 'Test',
      main: { fileName: 'Test.djson', dashboard, metadata: null, images: [] },
      widgets: [],
      fonts: [],
      otherFiles: [],
    },
    items: dashboard.Screens?.[0]?.Items ?? [],
  };
}

const written = ({ main }: DashboardPackage) => serializeDjson(main.dashboard);

/** The plan for the chart, drawn where its numbers say. */
function plan(items: readonly Item[], live = false) {
  return planResize(
    items,
    ['0'],
    () => ({ box: { left: 10, top: 20, width: 100, height: 50 }, turn: UPRIGHT, imageKnown: true }),
    live,
  );
}

function resized(text: string, delta: { x: number; y: number }) {
  const { dashboardPackage, items } = read(text);
  const found = plan(items);
  if (found === null) throw new Error('No plan');
  const handle = { x: -1, y: -1 } as const;
  const by = resize(found, handle, delta, { keepRatio: false, fromCentre: false });
  return written(resizeItems(dashboardPackage, 'Test.djson', 0, found, by));
}

describe('an item of an unknown type', () => {
  it('is exported as it was when nothing was edited', () => {
    expect(written(read(djson(BOX)).dashboardPackage)).toBe(djson(BOX));
  });

  it('is moved by changing its Left and Top only, and back again', () => {
    const { dashboardPackage, items } = read(djson(BOX));
    const move = planMove(items, ['0'], true);
    const moved = moveItems(dashboardPackage, 'Test.djson', 0, move, { left: 5, top: -8 });
    expect(written(moved)).toBe(
      djson(BOX).replace('"Left":10', '"Left":15').replace('"Top":20', '"Top":12'),
    );
    const back = moveItems(moved, 'Test.djson', 0, move, { left: 0, top: 0 });
    expect(written(back)).toBe(djson(BOX));
  });

  it('is resized by changing the four numbers of its box only', () => {
    expect(resized(djson(BOX), { x: -10, y: -5 })).toBe(
      djson('"Name":"chart","Width":110,"Left":0,"Height":55,"Top":15'),
    );
  });

  it.each([
    ['Width', '"Left":10,"Top":20,"Height":50', ['s', 'n'], '"Left":10,"Top":15,"Height":55'],
    [
      'Height',
      '"Left":10,"Top":20,"Width":100,"Height":"50"',
      ['e', 'w'],
      '"Left":0,"Top":20,"Width":110,"Height":"50"',
    ],
  ])(
    'keeps a %s that is no number, and the handles that need it away',
    (key, box, names, after) => {
      const { items } = read(djson(box));
      expect(whyNotResizable(items, '0', false)).toEqual([{ cause: 'size', keys: [key] }]);
      const found = plan(items);
      expect(found && resizeHandles(found)).toHaveLength(names.length);
      // The top-left handle goes on with the direction that is free.
      expect(plan(items)?.targets[0]?.free.has(key === 'Width' ? 'Width' : 'Height')).toBe(false);
      const { dashboardPackage } = read(djson(box));
      if (found === null) throw new Error('No plan');
      const handle = key === 'Width' ? ({ x: 0, y: -1 } as const) : ({ x: -1, y: 0 } as const);
      const by = resize(found, handle, { x: -10, y: -5 }, { keepRatio: false, fromCentre: false });
      expect(written(resizeItems(dashboardPackage, 'Test.djson', 0, found, by))).toBe(djson(after));
    },
  );

  it.each([
    ['without Left', '"Top":20,"Width":100,"Height":50'],
    ['with a text for Top', '"Left":10,"Top":"20","Width":100,"Height":50'],
  ])('%s is neither moved nor resized, but can be hidden and locked', (_, box) => {
    const { dashboardPackage, items } = read(djson(box));
    const move = planMove(items, ['0'], false);
    expect(move.movers).toEqual([]);
    expect(move.blocked.map(({ block }) => block.cause)).toEqual(['position']);
    expect(written(moveItems(dashboardPackage, 'Test.djson', 0, move, { left: 5, top: 5 }))).toBe(
      djson(box),
    );
    expect(whyNotResizable(items, '0', false)).toEqual([
      { cause: 'position', keys: ['Width', 'Height'] },
    ]);
    expect(plan(items)).toBeNull();

    const hidden = updateItem(dashboardPackage, 'Test.djson', 0, '0', (item) =>
      withSetting(item, 'Visible', false),
    );
    const locked = setItemLocks(hidden, 'Test.djson', 0, ['0'], true);
    expect(written(locked)).toBe(
      djson(box).replace('"Tail":null', '"Tail":null,"Visible":false,"IsFreezed":true'),
    );
    expect(written(setItemLocks(locked, 'Test.djson', 0, ['0'], false))).toBe(written(hidden));
  });

  it.each([
    ['a formula', '{"Formula":{"Expression":"1"},"Mode":2}'],
    ['a mode nobody knows', '{"Mode":9}'],
    ['no formula at all', '{}'],
  ])('counts a binding with %s as setting the value, in live mode', (_, binding) => {
    const bindings = ['Left', 'Height', 'Visible'].map((key) => `"${key}":${binding}`).join(',');
    const { items } = read(djson(`${BOX},"Bindings":{${bindings}}`));
    const [item] = items;
    expect(item && hasFormula(item, 'Visible')).toBe(true);
    expect(item && hasFormula(item, 'Width')).toBe(false);
    expect(planMove(items, ['0'], true).fixed).toEqual({ left: true, top: false });
    expect(planMove(items, ['0'], false).fixed).toEqual({ left: false, top: false });
    expect(plan(items, true)?.targets[0]?.free).toEqual(new Set(['Top', 'Width', 'AutoSizeScale']));
    expect(plan(items, false)?.targets[0]?.free.size).toBe(5);
  });
});
