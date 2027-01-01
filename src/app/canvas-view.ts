import { backingSize, fitScale, type Box, type Size } from '../renderer/geometry';
import {
  dashboardToPointer,
  pointerToDashboard,
  type Placement,
  type Point,
} from './dashboard-point';

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 16;
/** The room a fitted dashboard keeps to each edge of the canvas area, in CSS pixels. */
const FIT_MARGIN = 16;
/** How much of the dashboard panning leaves in view, along each axis, in CSS pixels. */
const PAN_KEEPS = 32;
/**
 * How much is enough when the view is not panned: more would move the point under a pointer that
 * is zooming at the edge of the area.
 */
const ZOOM_KEEPS = 1;

/**
 * A view the user has zoomed or moved: the dashboard point at the centre of the canvas area, so
 * that resizing the area keeps it there.
 */
export interface Zoomed {
  scale: number;
  centre: Point;
}

/** The view of the screen `key`, null while fitted, and those to come back to, by their screens. */
export interface ScreenView {
  key: string;
  zoomed: Zoomed | null;
  kept: ReadonlyMap<string, Zoomed | null>;
}

/** The view when the screen `key` takes over from `view`: as it was left if kept, else fitted. */
export function viewOfScreen(view: ScreenView, key: string, keep: readonly string[]): ScreenView {
  const left = new Map([...view.kept, [view.key, view.zoomed]]);
  return {
    key,
    zoomed: view.kept.get(key) ?? null,
    kept: new Map(keep.map((other) => [other, left.get(other) ?? null])),
  };
}

export function fittedPlacement(base: Size, area: Size): Placement {
  const scale = fitScale(base, {
    width: area.width - 2 * FIT_MARGIN,
    height: area.height - 2 * FIT_MARGIN,
  });
  return {
    scale,
    left: (area.width - base.width * scale) / 2,
    top: (area.height - base.height * scale) / 2,
  };
}

/** Where `zoomed` shows the dashboard in `area`; fitted when null. */
export function placementOf(zoomed: Zoomed | null, base: Size, area: Size): Placement {
  if (zoomed === null) return fittedPlacement(base, area);
  const { scale, centre } = zoomed;
  const placement = {
    scale,
    left: area.width / 2 - centre.x * scale,
    top: area.height / 2 - centre.y * scale,
  };
  return keepInView(placement, base, area, ZOOM_KEEPS);
}

export function zoomedOf(placement: Placement, area: Size): Zoomed {
  const centre = { x: area.width / 2, y: area.height / 2 };
  return { scale: placement.scale, centre: pointerToDashboard(centre, placement) };
}

/**
 * `placement` at `scale`, limited to 10 %–1600 %, with the dashboard point under `pointer` still
 * under it. A fitted scale beyond a limit stays reachable but goes no further.
 */
export function zoomAt(
  placement: Placement,
  base: Size,
  area: Size,
  pointer: Point,
  scale: number,
): Placement {
  if (!(placement.scale > 0)) return placement;
  const next = clamp(
    scale,
    Math.min(MIN_SCALE, placement.scale),
    Math.max(MAX_SCALE, placement.scale),
  );
  const point = pointerToDashboard(pointer, placement);
  const moved = dashboardToPointer(point, { scale: next, left: 0, top: 0 });
  const zoomed = { scale: next, left: pointer.x - moved.x, top: pointer.y - moved.y };
  return keepInView(zoomed, base, area, ZOOM_KEEPS);
}

/** `placement` moved by CSS pixels, as far as some of the dashboard stays in view. */
export function panBy(
  placement: Placement,
  base: Size,
  area: Size,
  dx: number,
  dy: number,
): Placement {
  const moved = { ...placement, left: placement.left + dx, top: placement.top + dy };
  return keepInView(moved, base, area, PAN_KEEPS);
}

/** `placement` itself while at least `least` of the dashboard shows on each axis. */
function keepInView(placement: Placement, base: Size, area: Size, least: number): Placement {
  const axis = (start: number, size: number, room: number) => {
    const kept = Math.min(least, size, room);
    return clamp(start, kept - size, room - kept);
  };
  return {
    scale: placement.scale,
    left: axis(placement.left, base.width * placement.scale, area.width),
    top: axis(placement.top, base.height * placement.scale, area.height),
  };
}

/** The part of the placed dashboard that lies in the canvas area, on whole device pixels. */
export interface VisiblePart {
  /** Device pixels per dashboard pixel. */
  pixelRatio: number;
  /** The part, in device pixels from the dashboard's top-left corner. */
  drawing: Box;
  /** The same part, in CSS pixels from the canvas area's top-left corner. */
  css: Box;
}

/** All of the canvas area, in device pixels from the dashboard's top-left corner. */
export function wholeArea(placement: Placement, area: Size, devicePixelRatio: number): Box {
  return {
    left: 0 - Math.round(placement.left * devicePixelRatio),
    top: 0 - Math.round(placement.top * devicePixelRatio),
    width: Math.ceil(area.width * devicePixelRatio),
    height: Math.ceil(area.height * devicePixelRatio),
  };
}

/** Where a part of `whole`, which is the canvas area, lies in it, in CSS pixels. */
export function partInArea(part: Box, whole: Box, devicePixelRatio: number): Box {
  return {
    left: (part.left - whole.left) / devicePixelRatio,
    top: (part.top - whole.top) / devicePixelRatio,
    width: part.width / devicePixelRatio,
    height: part.height / devicePixelRatio,
  };
}

export function visiblePart(
  placement: Placement,
  base: Size,
  area: Size,
  devicePixelRatio: number,
): VisiblePart {
  const pixelRatio = placement.scale * devicePixelRatio;
  const full = backingSize(base, pixelRatio);
  const axis = (start: number, size: number, room: number) => {
    const first = Math.round(start * devicePixelRatio);
    const from = Math.max(0, first);
    const to = Math.min(Math.ceil(room * devicePixelRatio), first + size);
    return { offset: from - first, from, length: Math.max(0, to - from) };
  };
  const x = axis(placement.left, full.width, area.width);
  const y = axis(placement.top, full.height, area.height);
  return {
    pixelRatio,
    drawing: { left: x.offset, top: y.offset, width: x.length, height: y.length },
    css: {
      left: x.from / devicePixelRatio,
      top: y.from / devicePixelRatio,
      width: x.length / devicePixelRatio,
      height: y.length / devicePixelRatio,
    },
  };
}

/** A wheel event's movement in CSS pixels; `deltaMode` counts pixels, lines or pages. */
export function wheelPixels(
  { deltaX, deltaY, deltaMode }: Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode'>,
  area: Size,
): Point {
  const unit = (page: number) => (deltaMode === 1 ? 16 : deltaMode === 2 ? page : 1);
  return { x: deltaX * unit(area.width), y: deltaY * unit(area.height) };
}

/**
 * The zoom factor of a Cmd/Ctrl + wheel movement of `pixels`, down zooming out. A mouse wheel's
 * notch is limited, so that it does not jump; a pinch sends small movements.
 */
export function wheelZoomFactor(pixels: number): number {
  return Math.exp(-clamp(pixels, -25, 25) / 100);
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
