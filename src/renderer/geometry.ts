import { turnedAxes, UPRIGHT, type Box, type Size, type Turn } from '../model/geometry';

export type { Box, Size } from '../model/geometry';

/** The affine matrix `CanvasRenderingContext2D.transform(a, b, c, d, e, f)` takes. */
export interface Matrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export interface Point {
  x: number;
  y: number;
}

export const IDENTITY: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export function translation(x: number, y: number): Matrix {
  return { ...IDENTITY, e: x, f: y };
}

/** `inner`, then `outer`: what a canvas draws with after transforming by `outer`, then `inner`. */
export function multiply(outer: Matrix, inner: Matrix): Matrix {
  return {
    a: outer.a * inner.a + outer.c * inner.b,
    b: outer.b * inner.a + outer.d * inner.b,
    c: outer.a * inner.c + outer.c * inner.d,
    d: outer.b * inner.c + outer.d * inner.d,
    e: outer.a * inner.e + outer.c * inner.f + outer.e,
    f: outer.b * inner.e + outer.d * inner.f + outer.f,
  };
}

export function applyMatrix({ a, b, c, d, e, f }: Matrix, { x, y }: Point): Point {
  return { x: a * x + c * y + e, y: b * x + d * y + f };
}

/** The point `matrix` takes to `point`; the matrix must have an inverse. */
export function applyInverse({ a, b, c, d, e, f }: Matrix, point: Point): Point {
  const x = point.x - e;
  const y = point.y - f;
  const determinant = a * d - b * c;
  return { x: (d * x - c * y) / determinant, y: (a * y - b * x) / determinant };
}

/** Skew and clockwise rotation (y points down) about the centre of `box`. */
export function turnAboutCentre(box: Box, turn: Turn): Matrix {
  const { a, b, c, d } = turnedAxes(turn);
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  return { a, b, c, d, e: cx - cx * a - cy * c, f: cy - cx * b - cy * d };
}

export function rotationAboutCentre(box: Box, degrees: number): Matrix {
  return turnAboutCentre(box, { ...UPRIGHT, rotation: degrees });
}

export function inflated({ left, top, width, height }: Box, by: number): Box {
  return { left: left - by, top: top - by, width: width + 2 * by, height: height + 2 * by };
}

export function transformedBounds(box: Box, { a, b, c, d, e, f }: Matrix): Box {
  const x = a * box.left + c * box.top + e;
  const y = b * box.left + d * box.top + f;
  const dx = a * box.width;
  const dy = b * box.width;
  const ex = c * box.height;
  const ey = d * box.height;
  return {
    left: x + Math.min(0, dx) + Math.min(0, ex),
    top: y + Math.min(0, dy) + Math.min(0, ey),
    width: Math.abs(dx) + Math.abs(ex),
    height: Math.abs(dy) + Math.abs(ey),
  };
}

/** Whether the point lies in the box or on its edge. */
export function insideBox({ left, top, width, height }: Box, { x, y }: Point): boolean {
  return x >= left && x <= left + width && y >= top && y <= top + height;
}

/** The corners of `box` from its top-left one, clockwise before `matrix` moves them. */
export function boxCorners({ left, top, width, height }: Box, matrix: Matrix): Point[] {
  return [
    { x: left, y: top },
    { x: left + width, y: top },
    { x: left + width, y: top + height },
    { x: left, y: top + height },
  ].map((corner) => applyMatrix(matrix, corner));
}

/** The part of a convex polygon in the box, its edge included; empty when there is none. */
export function clipPolygon(polygon: readonly Point[], box: Box): Point[] {
  const { left, top, width, height } = box;
  // How far a point is inside each side.
  const sides: ((point: Point) => number)[] = [
    ({ x }) => x - left,
    ({ x }) => left + width - x,
    ({ y }) => y - top,
    ({ y }) => top + height - y,
  ];
  let points = [...polygon];
  for (const depth of sides) {
    points = points.flatMap((point, i) => {
      const before = points.at(i - 1) ?? point;
      const [from, to] = [depth(before), depth(point)];
      const kept = to >= 0 ? [point] : [];
      if (from >= 0 === to >= 0) return kept;
      const part = from / (from - to);
      const crossing = {
        x: before.x + (point.x - before.x) * part,
        y: before.y + (point.y - before.y) * part,
      };
      return [crossing, ...kept];
    });
  }
  return points;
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
