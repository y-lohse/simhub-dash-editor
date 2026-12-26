import { inflated, transformedBounds, type Box, type Size } from './geometry';
import type { ScreenAssets, ScreenContext } from './render-screen';

export interface Effects {
  /** 0 to 1. */
  readonly opacity: number;
  /** How far a blur spreads, in canvas pixels; 0 for none. */
  readonly blur: number;
}

/** Draws what `paint` draws in `box` as one picture, blurred and see-through as a whole. */
export function composite<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  { opacity, blur }: Effects,
  createSurface: ScreenAssets<Bitmap>['createSurface'],
  box: Box | null,
  paint: (target: ScreenContext<Bitmap>) => void,
): void {
  if (opacity === 1 && blur === 0) {
    paint(ctx);
    return;
  }
  const matrix = ctx.getTransform();
  const { a, b, c, d, e, f } = matrix;
  // What lies outside the canvas is blurred into it.
  const spread = Math.ceil(blur);
  const bounds = inflated(
    box === null ? { left: 0, top: 0, width: 0, height: 0 } : transformedBounds(box, matrix),
    spread,
  );
  const left = Math.max(-spread, Math.floor(bounds.left));
  const top = Math.max(-spread, Math.floor(bounds.top));
  const width = Math.min(ctx.canvas.width + spread, Math.ceil(bounds.left + bounds.width)) - left;
  const height = Math.min(ctx.canvas.height + spread, Math.ceil(bounds.top + bounds.height)) - top;
  const visible = width > 0 && height > 0;
  // Still visit off-canvas content for warnings and layer copy accounting.
  const surface = createSurface(visible ? width : 1, visible ? height : 1);
  surface.ctx.setTransform(a, b, c, d, e - left, f - top);
  paint(surface.ctx);
  if (!visible) return;

  // Blit at integer device coordinates without resampling. The caller's clip still applies.
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha *= opacity;
  // docs/format/simhub-item-model.md, "Effects": the standard deviation of WPF's blur.
  if (blur > 0) ctx.filter = `blur(${String(blur / 3)}px)`;
  ctx.drawImage(surface.bitmap, left, top, width, height);
  ctx.restore();
}
