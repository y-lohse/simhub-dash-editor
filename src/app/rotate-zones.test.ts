import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { pointerTurn, turnedRotation } from '../model/rotate-items';
import { applyMatrix, rotationAboutCentre, type Point } from '../renderer/geometry';
import { itemOutlines } from '../renderer/item-outlines';
import { rotateZones, rotationCentre } from './rotate-zones';

const corners = (width: number, height: number) => [
  { x: 100, y: 100 },
  { x: 100 + width, y: 100 },
  { x: 100 + width, y: 100 + height },
  { x: 100, y: 100 + height },
];

describe('rotateZones', () => {
  it('is a square of 20 px outwards from each corner', () => {
    const zones = rotateZones(corners(200, 100));
    expect(zones.map(({ name }) => name)).toEqual(['nw', 'ne', 'se', 'sw']);
    expect(zones[0]?.points).toEqual([
      { x: 100, y: 100 },
      { x: 80, y: 100 },
      { x: 80, y: 80 },
      { x: 100, y: 80 },
    ]);
    expect(zones[2]?.points[2]).toEqual({ x: 320, y: 220 });
  });

  it('starts off a tiny item, with its handles', () => {
    const [nw, ne] = rotateZones(corners(2, 2));
    // The corner handles are 32 apart around the centre.
    expect(nw?.points[0]).toEqual({ x: 85, y: 85 });
    expect(ne?.points[0]).toEqual({ x: 117, y: 85 });
  });

  it('turns the cursor with the corner and the item', () => {
    const angles = (points: readonly Point[]) =>
      rotateZones(points).map(
        ({ cursor }) => /rotate\((-?\d+)/.exec(decodeURIComponent(cursor))?.[1],
      );
    expect(angles(corners(100, 100))).toEqual(['-135', '-45', '45', '135']);
    const box = { left: 0, top: 0, width: 100, height: 100 };
    const turned = corners(100, 100).map((point) =>
      applyMatrix(rotationAboutCentre(box, 30), point),
    );
    expect(angles(turned)).toEqual(['-105', '-15', '75', '165']);
  });
});

describe('turning an item in a rotated group', () => {
  const type = (name: string) =>
    `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;
  const item = (name: string, box: number[], more: JsonObject = {}): JsonObject => {
    const [Left = 0, Top = 0, Width = 0, Height = 0] = box;
    return { $type: type(name), Visible: true, Left, Top, Width, Height, ...more };
  };
  const child = item('RectangleItem', [40, 40, 20, 20], { Rotation: 10 });
  const inner = item('GroupItem', [0, 0, 100, 100], { Rotation: 60, Childrens: [child] });
  const outer = item('GroupItem', [100, 100, 100, 100], { Rotation: 30, Childrens: [inner] });
  const json = JSON.stringify({ Screens: [{ Items: [outer] }] });
  const parsed = parseDjson(new TextEncoder().encode(json), 'Test.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const outlines = itemOutlines({ width: 800, height: 480 }, parsed.value.Screens?.[0] ?? {}, {
    images: new Map(),
    widgets: new Map(),
    widgetScreens: new Map(),
    layerCopies: new Map(),
  });

  it('goes around its centre on the dashboard, and writes its own angle only', () => {
    const centre = rotationCentre(outlines, '0.0.0');
    // The child is at the centre of both groups, so their turns do not move it.
    expect(centre?.x).toBeCloseTo(150);
    expect(centre?.y).toBeCloseTo(150);
    if (centre === null) return;
    // It is drawn at 100°; the pointer goes a quarter turn from wherever it pressed.
    const by = pointerTurn(centre, { x: 180, y: 150 }, { x: 150, y: 180 });
    expect(turnedRotation(10, by, false)).toBe(100);
    expect(turnedRotation(10, by, true)).toBe(105);
  });

  it('has no centre for an item that is not drawn', () => {
    expect(rotationCentre(outlines, '1')).toBeNull();
  });
});
