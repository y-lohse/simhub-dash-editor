// How WPF's Border turns widths and radii into shapes: docs/format/simhub-item-model.md,
// "Background and BorderStyle".
import type { Sides } from '../model/geometry';
import { insideBox, type Box, type Point } from './geometry';

export type { Sides } from '../model/geometry';

/** Per-corner radii, as `RadiusTopLeft`/`RadiusTopRight`/`RadiusBottomRight`/`RadiusBottomLeft`. */
export interface Corners {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
}

/** A corner drawn as a quarter ellipse with these horizontal and vertical radii. */
export interface CornerSize {
  x: number;
  y: number;
}

/** A box whose corners are quarter ellipses. */
export interface RoundedBox {
  box: Box;
  topLeft: CornerSize;
  topRight: CornerSize;
  bottomRight: CornerSize;
  bottomLeft: CornerSize;
}

export const NO_SIDES: Sides = { left: 0, top: 0, right: 0, bottom: 0 };
export const NO_CORNERS: Corners = { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 };

/** The outline of `box` with `radii` and no border: the background's shape. */
export function plainShape(box: Box, radii: Corners): RoundedBox {
  return outerShape(box, NO_SIDES, radii);
}

/** The outer edge of the border band, at the box's edge. */
export function outerShape(box: Box, widths: Sides, radii: Corners): RoundedBox {
  const corner = (radius: number, sideX: number, sideY: number): CornerSize =>
    radius === 0 ? { x: 0, y: 0 } : { x: radius + sideX / 2, y: radius + sideY / 2 };
  return fitCorners(box, {
    topLeft: corner(radii.topLeft, widths.left, widths.top),
    topRight: corner(radii.topRight, widths.right, widths.top),
    bottomRight: corner(radii.bottomRight, widths.right, widths.bottom),
    bottomLeft: corner(radii.bottomLeft, widths.left, widths.bottom),
  });
}

/** The inner edge of the border band; null when the widths leave no area inside. */
export function innerShape(box: Box, widths: Sides, radii: Corners): RoundedBox | null {
  const inner = deflate(box, widths);
  if (inner.width === 0 || inner.height === 0) return null;
  const corner = (radius: number, sideX: number, sideY: number): CornerSize => ({
    x: Math.max(0, radius - sideX / 2),
    y: Math.max(0, radius - sideY / 2),
  });
  return fitCorners(inner, {
    topLeft: corner(radii.topLeft, widths.left, widths.top),
    topRight: corner(radii.topRight, widths.right, widths.top),
    bottomRight: corner(radii.bottomRight, widths.right, widths.bottom),
    bottomLeft: corner(radii.bottomLeft, widths.left, widths.bottom),
  });
}

/** `box` minus `widths` on each side, never narrower than 0. */
export function deflate(box: Box, widths: Sides): Box {
  return {
    left: box.left + widths.left,
    top: box.top + widths.top,
    width: Math.max(0, box.width - widths.left - widths.right),
    height: Math.max(0, box.height - widths.top - widths.bottom),
  };
}

/** Whether the point lies in the box and not outside one of its rounded corners. */
export function insideRoundedBox(shape: RoundedBox, { x, y }: Point): boolean {
  const { left, top, width, height } = shape.box;
  // How far the point is into each corner's quarter ellipse, from the ellipse's centre outwards.
  const cutBy = (corner: CornerSize, fromSideX: number, fromSideY: number) =>
    fromSideX < corner.x &&
    fromSideY < corner.y &&
    ((corner.x - fromSideX) / corner.x) ** 2 + ((corner.y - fromSideY) / corner.y) ** 2 > 1;
  const [toRight, toBottom] = [left + width - x, top + height - y];
  return (
    insideBox(shape.box, { x, y }) &&
    !cutBy(shape.topLeft, x - left, y - top) &&
    !cutBy(shape.topRight, toRight, y - top) &&
    !cutBy(shape.bottomRight, toRight, toBottom) &&
    !cutBy(shape.bottomLeft, x - left, toBottom)
  );
}

type CornerSizes = Omit<RoundedBox, 'box'>;

/** Where two corners on one side would overlap, splits that side between them in proportion. */
function fitCorners(box: Box, corners: CornerSizes): RoundedBox {
  const { width, height } = box;
  const topLeft = { ...corners.topLeft };
  const topRight = { ...corners.topRight };
  const bottomRight = { ...corners.bottomRight };
  const bottomLeft = { ...corners.bottomLeft };
  if (topLeft.x + topRight.x > width) {
    topLeft.x = (topLeft.x / (topLeft.x + topRight.x)) * width;
    topRight.x = width - topLeft.x;
  }
  if (topRight.y + bottomRight.y > height) {
    topRight.y = (topRight.y / (topRight.y + bottomRight.y)) * height;
    bottomRight.y = height - topRight.y;
  }
  if (bottomLeft.x + bottomRight.x > width) {
    bottomLeft.x = (bottomLeft.x / (bottomLeft.x + bottomRight.x)) * width;
    bottomRight.x = width - bottomLeft.x;
  }
  if (topLeft.y + bottomLeft.y > height) {
    topLeft.y = (topLeft.y / (topLeft.y + bottomLeft.y)) * height;
    bottomLeft.y = height - topLeft.y;
  }
  return { box, topLeft, topRight, bottomRight, bottomLeft };
}
