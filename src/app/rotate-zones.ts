// Where a drag turns the selected item, around what, and the cursor shown there.
import { applyMatrix, type Point } from '../renderer/geometry';
import type { ItemOutline } from '../renderer/item-outlines';
import { HANDLE_SIZE, handlePlaces } from './handle-places';

/** The side of a zone in CSS pixels, from the corner handle's centre outwards. */
export const ZONE_SIZE = 20;

const CORNERS = [
  { x: -1, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 1 },
  { x: -1, y: 1 },
] as const;

export interface RotateZone {
  /** `nw`, `ne`…, after the corner of the item it is at. */
  readonly name: string;
  /** A square outside the corner, turned with the item, in CSS pixels. */
  readonly points: readonly Point[];
  readonly cursor: string;
}

/**
 * The zones at the outline with `corners` (from the top-left one clockwise, in CSS pixels). They
 * start where the resize handles of the corners are, so that those of a small item stay apart.
 */
export function rotateZones(corners: readonly Point[]): RotateZone[] {
  const [topLeft, topRight, , bottomLeft] = corners;
  if (!topLeft || !topRight || !bottomLeft) throw new Error('An outline has four corners');
  const unit = (to: Point) => {
    const x = to.x - topLeft.x;
    const y = to.y - topLeft.y;
    const length = Math.hypot(x, y);
    return { x: x / length, y: y / length };
  };
  const across = unit(topRight);
  const down = unit(bottomLeft);
  return handlePlaces(corners, CORNERS, HANDLE_SIZE).map(({ name, at, handle: { x, y } }) => {
    const u = { x: across.x * x * ZONE_SIZE, y: across.y * x * ZONE_SIZE };
    const v = { x: down.x * y * ZONE_SIZE, y: down.y * y * ZONE_SIZE };
    return {
      name,
      points: [
        at,
        { x: at.x + u.x, y: at.y + u.y },
        { x: at.x + u.x + v.x, y: at.y + u.y + v.y },
        { x: at.x + v.x, y: at.y + v.y },
      ],
      cursor: rotateCursor((Math.atan2(u.y + v.y, u.x + v.x) * 180) / Math.PI),
    };
  });
}

/** A curved double arrow bulging towards `degrees` clockwise from 3 o'clock. CSS has none. */
function rotateCursor(degrees: number): string {
  const path = 'M9 4.5Q19 12 9 19.5M9 4.5h5M9 4.5l1 5M9 19.5h5M9 19.5l1-5';
  const stroke = (colour: string, width: number) =>
    `<path d='${path}' fill='none' stroke='${colour}' stroke-width='${String(width)}' stroke-linecap='round' stroke-linejoin='round'/>`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24'><g transform='rotate(${String(Math.round(degrees))} 12 12)'>${stroke('white', 4)}${stroke('black', 1.5)}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, grab`;
}

/** The centre the item at `path` turns about, in dashboard pixels; null when it is not drawn. */
export function rotationCentre(outlines: readonly ItemOutline[], path: string): Point | null {
  const outline = outlines.find(
    (candidate) => !candidate.copy && !candidate.layer && candidate.path === path,
  );
  if (outline === undefined) return null;
  const { box, matrix } = outline;
  return applyMatrix(matrix, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
}
