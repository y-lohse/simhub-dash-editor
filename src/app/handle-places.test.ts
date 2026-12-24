import { describe, expect, it } from 'vitest';
import { HANDLES } from '../model/resize-items';
import { handlePlaces } from './handle-places';

const corners = (width: number, height: number) => [
  { x: 0, y: 0 },
  { x: width, y: 0 },
  { x: width, y: height },
  { x: 0, y: height },
];
const places = (width: number, height: number) =>
  new Map(handlePlaces(corners(width, height), HANDLES, 10).map((place) => [place.name, place]));

describe('handlePlaces', () => {
  it('centres the handles on the outline of a large item', () => {
    const large = places(200, 100);
    expect(large.get('nw')?.at).toEqual({ x: 0, y: 0 });
    expect(large.get('e')?.at).toEqual({ x: 200, y: 50 });
    expect(large.get('s')?.at).toEqual({ x: 100, y: 100 });
  });

  it('keeps them off a tiny item, and off each other', () => {
    const tiny = places(2, 2);
    // 32 apart around the centre: 10 px handles neither cover the item nor touch.
    expect(tiny.get('nw')?.at).toEqual({ x: -15, y: -15 });
    expect(tiny.get('e')?.at).toEqual({ x: 17, y: 1 });
    const flat = places(100, 16);
    expect(flat.get('n')?.at).toEqual({ x: 50, y: -8 });
    expect(flat.get('s')?.at).toEqual({ x: 50, y: 24 });
  });

  it('shows the cursor of the direction on the screen', () => {
    expect([...places(100, 100).values()].map(({ cursor }) => cursor)).toEqual([
      'nwse-resize',
      'ns-resize',
      'nesw-resize',
      'ew-resize',
      'nwse-resize',
      'ns-resize',
      'nesw-resize',
      'ew-resize',
    ]);
    // Turned by 90°: the top side is on the right.
    const turned = handlePlaces(
      [
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
        { x: 0, y: 0 },
      ],
      HANDLES,
      10,
    );
    expect(turned.find(({ name }) => name === 'n')).toMatchObject({
      at: { x: 100, y: 50 },
      cursor: 'ew-resize',
      angle: 90,
    });
  });
});
