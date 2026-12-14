/** A rectangle in dashboard base pixels, as SimHub's `Left`/`Top`/`Width`/`Height`. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** The affine matrix `CanvasRenderingContext2D.transform(a, b, c, d, e, f)` takes. */
export interface Matrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

/** Rotation by `degrees` clockwise (y points down) about the centre of `box`. */
export function rotationAboutCentre(box: Box, degrees: number): Matrix {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  return {
    a: cos,
    b: sin,
    c: -sin,
    d: cos,
    e: cx - cx * cos + cy * sin,
    f: cy - cx * sin - cy * cos,
  };
}

/** The smallest box containing every box; null for none. */
export function unionBox(boxes: Box[]): Box | null {
  const [first, ...rest] = boxes;
  if (first === undefined) return null;
  let left = first.left;
  let top = first.top;
  let right = first.left + first.width;
  let bottom = first.top + first.height;
  for (const box of rest) {
    left = Math.min(left, box.left);
    top = Math.min(top, box.top);
    right = Math.max(right, box.left + box.width);
    bottom = Math.max(bottom, box.top + box.height);
  }
  return { left, top, width: right - left, height: bottom - top };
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
