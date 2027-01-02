import {
  turnAboutCentre,
  type Matrix,
  type Point,
  UPRIGHT,
  type Box,
  type Size,
} from '../model/geometry';

export {
  type Box,
  type Size,
  type Point,
  type Matrix,
  IDENTITY,
  translation,
  multiply,
  applyMatrix,
  turnAboutCentre,
  transformedBounds,
  boxCorners,
  clipPolygon,
} from '../model/geometry';

/** The point `matrix` takes to `point`; the matrix must have an inverse. */
export function applyInverse({ a, b, c, d, e, f }: Matrix, point: Point): Point {
  const x = point.x - e;
  const y = point.y - f;
  const determinant = a * d - b * c;
  return { x: (d * x - c * y) / determinant, y: (a * y - b * x) / determinant };
}

export function rotationAboutCentre(box: Box, degrees: number): Matrix {
  return turnAboutCentre(box, { ...UPRIGHT, rotation: degrees });
}

export function inflated({ left, top, width, height }: Box, by: number): Box {
  return { left: left - by, top: top - by, width: width + 2 * by, height: height + 2 * by };
}

/** Whether the point lies in the box or on its edge. */
export function insideBox({ left, top, width, height }: Box, { x, y }: Point): boolean {
  return x >= left && x <= left + width && y >= top && y <= top + height;
}

/** The smallest box around both; null is no box. */
export function unionBox(a: Box | null, b: Box | null): Box | null {
  if (a === null || b === null) return a ?? b;
  const left = Math.min(a.left, b.left);
  const top = Math.min(a.top, b.top);
  return {
    left,
    top,
    width: Math.max(a.left + a.width, b.left + b.width) - left,
    height: Math.max(a.top + a.height, b.top + b.height) - top,
  };
}

/** The largest scale at which `content` fits inside `available`, keeping its proportions. */
export function fitScale(content: Size, available: Size): number {
  return Math.max(0, Math.min(available.width / content.width, available.height / content.height));
}

/** Canvas backing-store size in device pixels for `base` drawn at `pixelRatio` device pixels per base pixel. */
export function backingSize(base: Size, pixelRatio: number): Size {
  return {
    width: Math.max(1, Math.round(base.width * pixelRatio)),
    height: Math.max(1, Math.round(base.height * pixelRatio)),
  };
}
