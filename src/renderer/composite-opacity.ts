import { transformedBounds, type Box, type Size } from './geometry';
import type { ScreenAssets, ScreenContext } from './render-screen';

export function compositeOpacity<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  opacity: number,
  createSurface: ScreenAssets<Bitmap>['createSurface'],
  box: Box | null,
  paint: (target: ScreenContext<Bitmap>) => void,
): void {
  if (opacity === 1) {
    paint(ctx);
    return;
  }
  const matrix = ctx.getTransform();
  const { a, b, c, d, e, f } = matrix;
  const bounds =
    box === null ? { left: 0, top: 0, width: 0, height: 0 } : transformedBounds(box, matrix);
  const left = Math.max(0, Math.floor(bounds.left));
  const top = Math.max(0, Math.floor(bounds.top));
  const width = Math.min(ctx.canvas.width, Math.ceil(bounds.left + bounds.width)) - left;
  const height = Math.min(ctx.canvas.height, Math.ceil(bounds.top + bounds.height)) - top;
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
  ctx.drawImage(surface.bitmap, left, top, width, height);
  ctx.restore();
}
