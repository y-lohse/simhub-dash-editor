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
