import { describe, expect, it } from 'vitest';
import { itemAtPath } from '../model/containers';
import { ITEM_ID, type DashboardPackage } from '../model/dashboard';
import type { ItemPlace } from '../model/edit-structure';
import { parseDjson } from '../model/parse-djson';
import { itemOutlines, outlineCorners, type OutlineAssets } from '../renderer/item-outlines';
import type { DrawnItems } from './item-places';
import { movedInList } from './list-move';

const type = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;
const rectangle = (Name: string, more: object = {}) => ({
  $type: type('RectangleItem'),
  Name,
  Left: 40,
  Top: 30,
  Width: 100,
  Height: 50,
  ...more,
});
const group = (Name: string, Childrens: object[], more: object = {}) => ({
  $type: type('GroupItem'),
  Name,
  Left: 300,
  Top: 100,
  Width: 200,
  Height: 200,
  Childrens,
  ...more,
});
const layer = (Name: string, Childrens: object[], more: object = {}) => ({
  $type: type('Layer'),
  Name,
  Childrens,
  ...more,
});

// No item here needs an image or a widget.
const assets: OutlineAssets = {
  images: new Map(),
  widgets: new Map(),
  widgetScreens: new Map(),
  layerCopies: new Map(),
};

function packageOf(...screens: object[][]): DashboardPackage {
  const json = JSON.stringify({ Screens: screens.map((Items) => ({ Items })) });
  const parsed = parseDjson(new TextEncoder().encode(json), 'T.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const main = { fileName: 'T.djson', dashboard: parsed.value, metadata: null, images: null };
  return { folderName: 'T', main, widgets: [], fonts: [], otherFiles: [] };
}

function drawn(dashboardPackage: DashboardPackage, screenIndex: number): DrawnItems {
  const screen = dashboardPackage.main.dashboard.Screens?.[screenIndex] ?? {};
  return {
    screen: { fileName: 'T.djson', screenIndex },
    items: screen.Items ?? [],
    outlines: itemOutlines({ width: 800, height: 480 }, screen, assets),
  };
}

function move(
  source: DashboardPackage,
  paths: string[],
  container: string,
  index: number,
  screenIndex = 0,
) {
  const place: ItemPlace = { fileName: 'T.djson', screenIndex, container, index };
  const result = movedInList(
    source,
    drawn(source, 0),
    paths,
    drawn(source, screenIndex),
    place,
  );
  if ('refusal' in result) throw new Error(result.refusal);
  return result;
}

const at = (dashboardPackage: DashboardPackage, path: string, screenIndex = 0) => {
  const found = itemAtPath(drawn(dashboardPackage, screenIndex).items, path);
  if (found === undefined) throw new Error(`Nothing at ${path}`);
  return found;
};

function corners(dashboardPackage: DashboardPackage, path: string, screenIndex = 0) {
  const outline = drawn(dashboardPackage, screenIndex).outlines.find((each) => each.path === path);
  if (outline === undefined) throw new Error(`Nothing drawn at ${path}`);
  return outlineCorners(outline).map(({ x, y }) => [
    Math.round(x * 1000) / 1000,
    Math.round(y * 1000) / 1000,
  ]);
}

describe('movedInList', () => {
  it('keeps the items the same ones, in their order and in place, into a rotated group', () => {
    const source = packageOf([
      rectangle('a'),
      group('g', [], { Rotation: 30 }),
      rectangle('b', { Left: 200 }),
    ]);
    const result = move(source, ['0', '2'], '1', 0);
    // The group is first once those before it are gone.
    expect(result.paths).toEqual(['0.0', '0.1']);
    expect(result.notice).toBeNull();
    expect(at(result.dashboardPackage, '0.0')[ITEM_ID]).toBe(at(source, '0')[ITEM_ID]);
    expect(corners(result.dashboardPackage, '0.0')).toEqual(corners(source, '0'));
    expect(corners(result.dashboardPackage, '0.1')).toEqual(corners(source, '2'));
  });

  it('keeps the place out of a group with padding', () => {
    const source = packageOf([group('g', [rectangle('a')], { PaddingLeft: 7, PaddingTop: 9 })]);
    const result = move(source, ['0.0'], '', 1);
    expect(result.paths).toEqual(['1']);
    expect(corners(result.dashboardPackage, '1')).toEqual(corners(source, '0.0'));
  });

  it('writes no position when only the order changes', () => {
    const source = packageOf([group('g', [rectangle('a'), rectangle('b')], { Rotation: 30 })]);
    const result = move(source, ['0.0'], '0', 2);
    expect(at(result.dashboardPackage, '0.1')).toBe(at(source, '0.0'));
    expect(result.notice).toBeNull();
  });

  it('changes nothing when the items are there already', () => {
    const source = packageOf([rectangle('a'), rectangle('b')]);
    expect(move(source, ['0'], '', 0).dashboardPackage).toBe(source);
    expect(move(source, ['0'], '', 1).dashboardPackage).toBe(source);
    expect(move(source, ['0', '1'], '', 2).dashboardPackage).toBe(source);
  });

  it('says that a formula or a layout keeps an item from its place', () => {
    const bound = rectangle('bound', {
      Bindings: { Left: { Formula: { Expression: '40' }, Mode: 2 } },
    });
    const source = packageOf([bound, group('g', []), group('stack', [], { ChildsPositioning: 1 })]);
    expect(move(source, ['0'], '1', 0).notice).toBe(
      'A formula sets Left of “bound”, so it may not be where it was.',
    );
    expect(move(source, ['1'], '2', 0).notice).toBe(
      'The group “stack” lines up its items, so it places what was moved.',
    );
  });

  it('reorders a locked item but does not take it out of its container', () => {
    const source = packageOf([
      group('g', [rectangle('locked', { IsFreezed: true }), rectangle('free')]),
    ]);
    expect(move(source, ['0.0'], '0', 2).paths).toEqual(['0.1']);
    const refused = move(source, ['0.0'], '', 1);
    expect(refused.dashboardPackage).toBe(source);
    expect(refused.notice).toBe('Locked items cannot be moved out of their container.');
    // The one that is free still goes.
    const partly = move(source, ['0.0', '0.1'], '', 1);
    expect(partly.paths).toEqual(['1']);
    expect(at(partly.dashboardPackage, '1').props['Name']).toBe('free');
    expect(partly.notice).toBe('Locked items cannot be moved out of their container.');
  });

  it('takes a group with a locked child along, but not such a layer', () => {
    const child = rectangle('locked', { IsFreezed: true });
    const source = packageOf([group('g', [child]), layer('l', [child])], []);
    expect(move(source, ['0'], '', 0, 1).paths).toEqual(['0']);
    expect(move(source, ['1'], '', 0, 1).dashboardPackage).toBe(source);
  });

  it('moves to another screen, at the same place', () => {
    const source = packageOf(
      [group('g', [rectangle('a')], { Rotation: 30 })],
      [rectangle('other')],
    );
    const result = move(source, ['0.0'], '', 1, 1);
    expect(result.paths).toEqual(['1']);
    expect(corners(result.dashboardPackage, '1', 1)).toEqual(corners(source, '0.0'));
  });

  it('refuses a widget into its own file', () => {
    const widget = { $type: type('WidgetItem'), FileName: 'W.djson', Left: 0, Top: 0 };
    const base = packageOf([widget]);
    const source: DashboardPackage = {
      ...base,
      widgets: [{ ...base.main, fileName: 'W.djson', dashboard: { Screens: [{ Items: [] }] } }],
    };
    const to = { fileName: 'W.djson', screenIndex: 0, container: '', index: 0 };
    const destination = { screen: to, items: [], outlines: [] };
    expect(movedInList(source, drawn(source, 0), ['0'], destination, to)).toEqual({
      refusal: 'A widget cannot contain itself, so “W.djson” cannot be moved into “W.djson”.',
    });
  });
});
