import { describe, expect, it } from 'vitest';
import type { RectangleItem } from '../../src/model/dashboard';
import type { LiveFrameRequest, RenderRequest } from './protocol';
import { itemCrop, renderScreens } from './render-plan';

const written: RenderRequest = { files: [], widget: null, screen: null, live: null };
const live: LiveFrameRequest = {
  gameState: 'driving',
  setValues: { Fuel: { type: 'number', value: 3 } },
  field: [],
  nowTicks: 0n,
  nowMs: 0,
  random: 0,
};
const screens = [{ Name: 'Pit' }, { Name: 'Race' }];

describe('renderScreens', () => {
  it('draws all written screens, but lets Auto choose the live one', () => {
    expect(renderScreens(screens, written)).toEqual([0, 1]);
    expect(renderScreens(screens, { ...written, live, item: 'Fuel' })).toBeNull();
  });

  it('pins a live screen by name or zero-based index', () => {
    expect(renderScreens(screens, { ...written, live, screen: 'Pit' })).toEqual([0]);
    expect(renderScreens(screens, { ...written, live, screen: '1' })).toEqual([1]);
  });

  it('lists the choices for an unknown screen and refuses a live widget', () => {
    expect(renderScreens(screens, { ...written, live, screen: '2' })).toBe(
      'No screen "2". Screens: 0: Pit, 1: Race.',
    );
    expect(renderScreens(screens, { ...written, live, widget: 'fuel.djson' })).toMatch(
      /main dashboard/,
    );
  });

  it('requires a single screen for a crop or a pinned frame', () => {
    expect(renderScreens(screens, { ...written, item: 'Fuel' })).toMatch(/--screen/);
    const same = [{ Name: 'Race' }, { Name: 'Race' }];
    expect(renderScreens(same, { ...written, screen: 'Race', live })).toMatch(/--screen/);
    expect(renderScreens(same, { ...written, screen: 'Race' })).toEqual([0, 1]);
  });
});

const base = { width: 200, height: 150 };
const fuel: RectangleItem = {
  kind: 'RectangleItem',
  props: {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins',
    Name: 'Fuel',
  },
};
function outline(path: string, left: number) {
  return {
    path,
    box: { left: 0, top: 0, width: 40, height: 20 },
    matrix: { a: 0, b: 1, c: -1, d: 0, e: left + 20, f: 90 },
  };
}

describe('itemCrop', () => {
  it('pads the rotated outline, rounds outwards and clips at the screen edges', () => {
    const screen = { Items: [fuel] };
    const outlines = [outline('0', 15.5)];
    expect(itemCrop(base, screen, outlines, 'Fuel')).toEqual({
      left: 0,
      top: 58,
      width: 68,
      height: 92,
    });
  });

  it('accepts a path and reports both paths for an ambiguous name', () => {
    const screen = { Items: [fuel, fuel] };
    const outlines = [outline('0', 15), outline('1', 100)];
    expect(itemCrop(base, screen, outlines, '1')).toEqual({
      left: 68,
      top: 58,
      width: 84,
      height: 92,
    });
    expect(itemCrop(base, screen, outlines, 'Fuel')).toMatch(/Ambiguous.*0, 1/);
  });

  it('refuses missing items and crops entirely outside the screen', () => {
    const screen = { Name: 'Race', Items: [fuel] };
    const outlines = [outline('0', 300)];
    expect(itemCrop(base, screen, outlines, 'Speed')).toMatch(/No item "Speed".*Race/);
    expect(itemCrop(base, screen, outlines, 'Fuel')).toMatch(/outside the screen/);
  });
});
