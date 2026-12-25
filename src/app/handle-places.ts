// Where the resize handles are on the screen, and the cursor each shows.
import type { Handle } from '../model/resize-items';
import type { Point } from '../renderer/geometry';

export interface HandlePlace {
  /** `n`, `se`…, after the sides of the item it is on. */
  readonly name: string;
  readonly handle: Handle;
  readonly at: Point;
  /** How far it is turned with the item, in degrees. */
  readonly angle: number;
  readonly cursor: string;
}

/** A handle's side in CSS pixels, whatever the zoom. */
export const HANDLE_SIZE = 10;
/** Below this side length, in CSS pixels, the handles leave the item. */
const SMALL = 32;
/** The resize cursors by the direction on the screen they point along, every 45° from 3 o'clock. */
const CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];

/**
 * The places of `handles` on the outline with `corners` (from the top-left one clockwise, in CSS
 * pixels), for handles `size` wide. On a small side they are outside the item, not over it: it can
 * still be grabbed to move it.
 */
export function handlePlaces(
  corners: readonly Point[],
  handles: readonly Handle[],
  size: number,
): HandlePlace[] {
  const [topLeft, topRight, bottomRight, bottomLeft] = corners;
  if (!topLeft || !topRight || !bottomRight || !bottomLeft) {
    throw new Error('An outline has four corners');
  }
  const side = (from: Point, to: Point) => {
    const x = to.x - from.x;
    const y = to.y - from.y;
    const length = Math.hypot(x, y);
    const apart = length >= SMALL ? length : Math.max(length + size, SMALL);
    return { x: x / length, y: y / length, apart };
  };
  const across = side(topLeft, topRight);
  const down = side(topLeft, bottomLeft);
  const centre = { x: (topLeft.x + bottomRight.x) / 2, y: (topLeft.y + bottomRight.y) / 2 };
  const angle = (Math.atan2(across.y, across.x) * 180) / Math.PI;
  return handles.map((handle) => {
    const { x, y } = handle;
    const toward = { x: across.x * x + down.x * y, y: across.y * x + down.y * y };
    const eighth = Math.round((Math.atan2(toward.y, toward.x) * 4) / Math.PI);
    return {
      name: `${['n', '', 's'][y + 1] ?? ''}${['w', '', 'e'][x + 1] ?? ''}`,
      handle,
      at: {
        x: centre.x + (across.x * x * across.apart + down.x * y * down.apart) / 2,
        y: centre.y + (across.y * x * across.apart + down.y * y * down.apart) / 2,
      },
      angle,
      cursor: CURSORS[((eighth % 4) + 4) % 4] ?? 'move',
    };
  });
}
