import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { itemOutlines } from '../renderer/item-outlines';
import { commonOutline, shiftedByResize, snapTargets } from './snap-targets';

const base = { width: 400, height: 300 };
const TYPE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.';

function item(kind: string, box: number[], props: JsonObject = {}): JsonObject {
  const [Left = 0, Top = 0, Width = 0, Height = 0] = box;
  return {
    $type: `${TYPE}${kind}, SimHub.Plugins`,
    Visible: true,
    ...{ Left, Top, Width, Height },
    ...props,
  };
}
const rect = (box: number[], props: JsonObject = {}) => item('RectangleItem', box, props);
const group = (box: number[], props: JsonObject, ...Childrens: JsonObject[]) =>
  item('GroupItem', box, { ...props, Childrens });
const layer = (props: JsonObject, ...Childrens: JsonObject[]): JsonObject => ({
  $type: `${TYPE}Layer, SimHub.Plugins`,
  Visible: true,
  ...props,
  Childrens,
});

function drawn(...items: JsonObject[]) {
  const json = JSON.stringify({
    BaseWidth: base.width,
    BaseHeight: base.height,
    Screens: [{ Items: items }],
  });
  const parsed = parseDjson(new TextEncoder().encode(json), 'snap.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const screen = parsed.value.Screens?.[0];
  if (screen === undefined) throw new Error('Missing test screen');
  const assets = {
    images: new Map(),
    widgets: new Map(),
    widgetScreens: new Map(),
    layerCopies: new Map(),
  };
  return { items: screen.Items ?? [], outlines: itemOutlines(base, screen, assets) };
}

/** The positions of the items' lines on an axis, without the screen's three. */
const positions = (
  { outlines }: ReturnType<typeof drawn>,
  axis: 'x' | 'y',
  excluded: string[] = [],
) => {
  const targets = snapTargets(outlines, base, excluded, []);
  return targets[axis].slice(3).map(({ at }) => Math.round(at * 100) / 100);
};

describe('snapTargets', () => {
  it('takes a rotated item by its surrounding box', () => {
    // 100 × 20 turned a quarter about (60, 20) covers 50 to 70 and -30 to 70.
    const screen = drawn(rect([10, 10, 100, 20], { Rotation: 90 }));
    expect(positions(screen, 'x')).toEqual([50, 60, 70]);
    expect(positions(screen, 'y')).toEqual([-30, 20, 70]);
  });

  it('takes items in groups where they are drawn, a turned group included', () => {
    const screen = drawn(group([100, 100, 100, 100], { Rotation: 90 }, rect([0, 0, 20, 10])));
    // The child's top-left corner is the group's, which turns to its top right.
    expect(positions(screen, 'x')).toEqual([100, 150, 200, 190, 195, 200]);
    expect(positions(screen, 'y')).toEqual([100, 150, 200, 100, 110, 120]);
  });

  it('leaves out the moved items, what they hold and their copies', () => {
    const screen = drawn(
      group([100, 100, 50, 50], {}, rect([0, 0, 20, 10])),
      layer({ Repetitions: 1, RepeatTopOffset: 40 }, rect([10, 10, 20, 20]), rect([40, 10, 8, 8])),
    );
    // The group and its child go together; the copy of a moved item goes with it.
    expect(positions(screen, 'x', ['0', '1.0'])).toEqual([40, 44, 48, 40, 44, 48]);
    expect(positions(screen, 'y', ['0', '1.0'])).toEqual([10, 14, 18, 50, 54, 58]);
    // A selected layer takes everything in it along.
    expect(positions(screen, 'x', ['0', '1'])).toEqual([]);
    // The layer itself is nothing drawn: only its items are targets.
    expect(positions(screen, 'x', ['0'])).toHaveLength(12);
  });

  it('leaves out what is hidden or cut off', () => {
    const screen = drawn(
      rect([10, 10, 20, 20], { Visible: false }),
      rect([10, 10, 20, 20], { Opacity: 0 }),
      rect([500, 10, 20, 20]),
      group([100, 100, 50, 50], {}, rect([80, 0, 20, 10])),
    );
    expect(positions(screen, 'x')).toEqual([100, 125, 150]);
  });

  it('gives the common outline of several items, turned ones by their surrounding box', () => {
    const { outlines } = drawn(rect([10, 10, 100, 20], { Rotation: 90 }), rect([200, 100, 10, 10]));
    const box = commonOutline(outlines, ['0', '1']);
    expect(box?.left).toBeCloseTo(50);
    expect(box?.top).toBeCloseTo(-30);
    expect(box?.width).toBeCloseTo(160);
    expect(box?.height).toBeCloseTo(140);
  });
});

describe('shiftedByResize', () => {
  const children = [rect([0, 0, 10, 10]), rect([0, 0, 10, 10]), rect([0, 0, 10, 10])];

  it('names the items a stack places after a resized one', () => {
    const { items } = drawn(group([0, 0, 100, 100], { ChildsPositioning: 1 }, ...children));
    expect(shiftedByResize(items, ['0.0'])).toEqual(['0.1', '0.2']);
    expect(shiftedByResize(items, ['0.2'])).toEqual([]);
  });

  it('names none in a group that places nothing, or on the screen', () => {
    const { items } = drawn(group([0, 0, 100, 100], {}, ...children), rect([0, 0, 1, 1]));
    expect(shiftedByResize(items, ['0.0'])).toEqual([]);
    expect(shiftedByResize(items, ['0'])).toEqual([]);
  });
});
