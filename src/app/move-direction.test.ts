import { describe, expect, it } from 'vitest';
import type { Screen } from '../model/dashboard';
import { planMove, allowed, movedPosition } from '../model/move-items';
import { IDENTITY } from '../renderer/geometry';
import { itemOutlines } from '../renderer/item-outlines';
import { arrowDistance, axisLocked, containerDistance, containerMatrix } from './move-direction';

const assets = {
  images: new Map(),
  widgets: new Map(),
  widgetScreens: new Map(),
  layerCopies: new Map(),
};
const box = { Left: 0, Top: 0, Width: 100, Height: 100 };

/** A rectangle in a layer in a group turned by 30°, itself in a group turned by 60°. */
const screen: Screen = {
  Items: [
    {
      kind: 'GroupItem',
      props: {
        $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GroupItem, SimHub.Plugins',
        ...box,
        Rotation: 60,
        Childrens: [
          {
            kind: 'GroupItem',
            props: {
              $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GroupItem, SimHub.Plugins',
              ...box,
              Rotation: 30,
              Childrens: [
                {
                  kind: 'Layer',
                  props: {
                    $type:
                      'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.Layer, SimHub.Plugins',
                    Childrens: [
                      {
                        kind: 'RectangleItem',
                        props: {
                          $type:
                            'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins',
                          ...box,
                          Left: 40,
                          Top: 50,
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
};
const items = screen.Items ?? [];
const outlines = itemOutlines({ width: 800, height: 480 }, screen, assets);

describe('movements on the screen in a container', () => {
  it('uses the turns of every group around the item, through a layer', () => {
    // 90° together: right on the screen is up in the group, down on the screen is right in it.
    const matrix = containerMatrix(outlines, items, '0.0.0.0');
    const right = containerDistance(matrix, { x: 10, y: 0 });
    expect(right.left).toBeCloseTo(0);
    expect(right.top).toBeCloseTo(-10);
    const down = containerDistance(matrix, { x: 0, y: 10 });
    expect(down.left).toBeCloseTo(10);
    expect(down.top).toBeCloseTo(0);
  });

  it('gives the new position in a turned group, and keeps a blocked Left', () => {
    // 60°: (10, 0) on the screen is (5, -8.66) in the group.
    const matrix = containerMatrix(outlines, items, '0.0');
    const plan = planMove(items, ['0.0.0.0'], true);
    const [mover] = plan.movers;
    if (mover === undefined) throw new Error('Nothing to move');
    const by = containerDistance(matrix, { x: 10, y: 0 });
    expect(movedPosition(mover, allowed(plan, by))).toEqual({ left: 45, top: 41 });
    const fixedLeft = { ...plan, fixed: { left: true, top: false } };
    expect(movedPosition(mover, allowed(fixedLeft, by))).toEqual({ left: 40, top: 41 });
  });

  it('is the screen itself outside groups', () => {
    expect(containerMatrix(outlines, items, '0')).toBe(IDENTITY);
  });

  it('keeps the larger direction on the screen while locked', () => {
    expect(axisLocked({ x: 5, y: -8 }, true)).toEqual({ x: 0, y: -8 });
    expect(axisLocked({ x: -9, y: 8 }, true)).toEqual({ x: -9, y: 0 });
    expect(axisLocked({ x: 5, y: -8 }, false)).toEqual({ x: 5, y: -8 });
  });

  it.each([
    [0, 'ArrowRight', { left: 1, top: 0 }],
    [0, 'ArrowUp', { left: 0, top: -1 }],
    [30, 'ArrowRight', { left: 1, top: 0 }],
    [45, 'ArrowRight', { left: 1, top: 0 }],
    [45, 'ArrowDown', { left: 0, top: 1 }],
    [60, 'ArrowRight', { left: 0, top: -1 }],
    [90, 'ArrowDown', { left: 1, top: 0 }],
    [180, 'ArrowRight', { left: -1, top: 0 }],
  ])('in a group turned by %s°, %s changes one value', (degrees, key, expected) => {
    const radians = (degrees * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const matrix = { a: cos, b: sin, c: -sin, d: cos, e: 30, f: 40 };
    expect(arrowDistance(matrix, key, 1)).toEqual(expected);
  });

  it('knows the arrow keys only', () => {
    expect(arrowDistance(IDENTITY, 'a', 1)).toBeNull();
    expect(arrowDistance(IDENTITY, 'ArrowLeft', 10)).toEqual({ left: -10, top: 0 });
  });
});
