import { describe, expect, it } from 'vitest';
import { itemAtPath } from '../model/containers';
import type { DashboardPackage } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { itemOutlines, outlineCorners, type OutlineAssets } from '../renderer/item-outlines';
import { pasted, type Clipboard } from './clipboard';
import type { DrawnItems } from './item-places';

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

// No item here needs an image or a widget.
const assets: OutlineAssets = {
  images: new Map(),
  widgets: new Map(),
  widgetScreens: new Map(),
  layerCopies: new Map(),
};

function file(fileName: string, ...screens: object[][]) {
  const json = JSON.stringify({ Screens: screens.map((Items) => ({ Items })) });
  const parsed = parseDjson(new TextEncoder().encode(json), fileName);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return { fileName, dashboard: parsed.value, metadata: null, images: null };
}

function packageOf(...screens: object[][]): DashboardPackage {
  return {
    folderName: 'T',
    main: file('T.djson', ...screens),
    widgets: [],
    fonts: [],
    otherFiles: [],
  };
}

function drawn(dashboardPackage: DashboardPackage, screenIndex: number): DrawnItems {
  const screen = dashboardPackage.main.dashboard.Screens?.[screenIndex] ?? {};
  return {
    screen: { fileName: 'T.djson', screenIndex },
    items: screen.Items ?? [],
    outlines: itemOutlines({ width: 800, height: 480 }, screen, assets),
  };
}

const copied = (dashboardPackage: DashboardPackage, ...paths: string[]): Clipboard => ({
  ...drawn(dashboardPackage, 0),
  paths,
});

/** Where the corners of the item at `path` are on screen, in whole thousandths. */
function corners(dashboardPackage: DashboardPackage, screenIndex: number, path: string) {
  const outline = drawn(dashboardPackage, screenIndex).outlines.find((each) => each.path === path);
  if (outline === undefined) throw new Error(`Nothing drawn at ${path}`);
  return outlineCorners(outline).map(({ x, y }) => [
    Math.round(x * 1000) / 1000,
    Math.round(y * 1000) / 1000,
  ]);
}

function paste(
  source: DashboardPackage,
  clipboard: Clipboard,
  screenIndex: number,
  container: string,
) {
  const result = pasted(source, clipboard, drawn(source, screenIndex), container);
  if ('refusal' in result) throw new Error(result.refusal);
  return result;
}

function props(
  dashboardPackage: DashboardPackage,
  screenIndex: number,
  path: string,
): Record<string, unknown> {
  return { ...itemAtPath(drawn(dashboardPackage, screenIndex).items, path)?.props };
}

describe('pasted', () => {
  const turned = group('turned', [rectangle('inside', { Left: 10, Top: 20 })], { Rotation: 30 });

  it('keeps the place on screen into a rotated group, in front, on another screen', () => {
    const source = packageOf([rectangle('a', { Rotation: 10 })], [turned]);
    const result = paste(source, copied(source, '0'), 1, '0');
    expect(result.paths).toEqual(['0.1']);
    expect(result.notice).toBeNull();
    expect(props(result.dashboardPackage, 1, '0.1')['Rotation']).toBe(-20);
    // The same four corners, up to the rounding the group clips nothing of.
    expect(corners(result.dashboardPackage, 1, '0.1')).toEqual(corners(source, 0, '0'));
  });

  it('keeps the place out of a rotated group', () => {
    const source = packageOf([turned], []);
    const result = paste(source, copied(source, '0.0'), 1, '');
    expect(corners(result.dashboardPackage, 1, '0')).toEqual(corners(source, 0, '0.0'));
  });

  it('does not shift where the original is, and is a snapshot', () => {
    const source = packageOf([turned]);
    const clipboard = copied(source, '0.0');
    const changed = packageOf([turned]);
    const result = paste(source, clipboard, 0, '0');
    expect(props(result.dashboardPackage, 0, '0.1')).toEqual({
      ...props(changed, 0, '0.0'),
      Name: 'inside 2',
    });
  });

  it('says that a formula keeps the item from the place', () => {
    const bound = rectangle('bound', {
      Bindings: { Left: { Formula: { Expression: '40' }, Mode: 2 } },
    });
    const source = packageOf([bound, turned]);
    const result = paste(source, copied(source, '0'), 0, '1');
    expect(result.notice).toBe('A formula sets Left of “bound”, so it may not be where it was.');
  });

  it('says that a group that lines up its items places what is pasted', () => {
    const source = packageOf([rectangle('a'), group('stack', [], { ChildsPositioning: 1 })]);
    const result = paste(source, copied(source, '0'), 0, '1');
    expect(result.notice).toBe(
      'The group “stack” lines up its items, so it places what was pasted.',
    );
  });

  it('refuses a widget into its own file', () => {
    const source = packageOf([{ $type: type('WidgetItem'), FileName: 'T.djson' }]);
    const clipboard = copied(source, '0');
    expect(pasted(source, clipboard, drawn(source, 0), '')).toEqual({
      refusal: 'A widget cannot contain itself, so “T.djson” cannot be pasted into “T.djson”.',
    });
  });
});
