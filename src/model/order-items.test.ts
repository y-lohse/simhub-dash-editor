import { describe, expect, it } from 'vitest';
import type { DashboardPackage, Item } from './dashboard';
import { canOrder, orderItems, type Order } from './order-items';
import { parseDjson } from './parse-djson';

const rectangle = (Name: string) => ({
  $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins',
  Name,
});
const layer = (Name: string, Childrens: object[]) => ({
  $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.Layer, SimHub.Plugins',
  Name,
  Childrens,
});

function packageOf(Items: object[]): DashboardPackage {
  const bytes = new TextEncoder().encode(JSON.stringify({ Screens: [{ Items }] }));
  const parsed = parseDjson(bytes, 'T.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const main = { fileName: 'T.djson', dashboard: parsed.value, metadata: null, images: null };
  return { folderName: 'T', main, widgets: [], fonts: [], otherFiles: [] };
}

const screen = { fileName: 'T.djson', screenIndex: 0 };
const itemsOf = (dashboardPackage: DashboardPackage): Item[] =>
  dashboardPackage.main.dashboard.Screens?.[0]?.Items ?? [];
const names = (items: readonly Item[]) =>
  items.map((item) => (typeof item.props['Name'] === 'string' ? item.props['Name'] : '')).join('');

const flat = () => packageOf(['a', 'b', 'c', 'd', 'e'].map(rectangle));
const ordered = (order: Order, ...paths: string[]) =>
  names(itemsOf(orderItems(flat(), screen, paths, order)));

describe('orderItems', () => {
  it('brings several to the front or back, in their own order', () => {
    // Chosen front first.
    expect(ordered('front', '2', '0')).toBe('bdeac');
    expect(ordered('back', '4', '2')).toBe('ceabd');
  });

  it('takes each one step past the next unselected item', () => {
    expect(ordered('forward', '2', '0')).toBe('badce');
    expect(ordered('backward', '4', '2')).toBe('acbed');
    expect(ordered('forward', '1', '2')).toBe('adbce');
    // The one in front stays, the other still steps.
    expect(ordered('forward', '4', '1')).toBe('acbde');
    expect(ordered('backward', '0', '3')).toBe('abdce');
  });

  it('keeps to the container of the items', () => {
    const before = packageOf([layer('l', [rectangle('a'), rectangle('b')]), rectangle('c')]);
    const after = itemsOf(orderItems(before, screen, ['0.0'], 'front'));
    expect(names(after)).toBe('lc');
    const inside = after[0]?.kind === 'Layer' ? (after[0].props.Childrens ?? []) : [];
    expect(names(inside)).toBe('ba');
  });

  it('changes nothing at the end, and says so beforehand', () => {
    const cases: [Order, string[]][] = [
      ['front', ['4', '3']],
      ['forward', ['3', '4']],
      ['back', ['0']],
      ['backward', ['1', '0']],
    ];
    const before = flat();
    for (const [order, paths] of cases) {
      expect(orderItems(before, screen, paths, order)).toBe(before);
      expect(canOrder(itemsOf(before), paths, order)).toBe(false);
    }
    expect(canOrder(itemsOf(before), ['4', '2'], 'front')).toBe(true);
    expect(canOrder(itemsOf(before), ['0', '2'], 'backward')).toBe(true);
  });
});
