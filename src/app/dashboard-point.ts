import type { Point } from '../renderer/geometry';

/** Here in CSS pixels of the canvas area, or in dashboard pixels. */
export type { Point } from '../renderer/geometry';

/** Where the dashboard is shown in the canvas area. */
export interface Placement {
  /** CSS pixels per dashboard pixel: the zoom, 1 being 100 %. */
  scale: number;
  /** The dashboard's top-left corner, in CSS pixels from the canvas area's. */
  left: number;
  top: number;
}

/**
 * The dashboard point under `pointer`, given in CSS pixels from the canvas area's top-left corner.
 * Every canvas feature converts through this. `scale` must be positive.
 */
export function pointerToDashboard(pointer: Point, { scale, left, top }: Placement): Point {
  return { x: (pointer.x - left) / scale, y: (pointer.y - top) / scale };
}

/** Where a dashboard point is shown, in CSS pixels from the canvas area's top-left corner. */
export function dashboardToPointer(point: Point, { scale, left, top }: Placement): Point {
  return { x: left + point.x * scale, y: top + point.y * scale };
}
