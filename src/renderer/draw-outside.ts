// What of a screen's items lies outside its edges: docs/decisions/0045-items-outside-the-screen.md.
import type { Dashboard, Item, Screen } from '../model/dashboard';
import { screenMatrix, type DrawTarget } from './draw-screen';
import { backingSize, transformedBounds, type Box, type Size } from './geometry';
import { startDrawing } from './picture-memory';
import {
  baseSize,
  itemBounds,
  renderItem,
  screenLayers,
  type ActiveAssets,
  type ScreenAssets,
} from './render-screen';

const OUTSIDE_OPACITY = 0.6;
/** A turned item that ends at the edge can pass it by a rounding error, in canvas pixels. */
const ROUNDING = 0.01;

/**
 * Draws on `canvas` what lies outside the screen's edges, faded, and nothing inside them. The canvas
 * is `part` of the drawing, as for `drawScreen`; it is left empty when no item reaches outside.
 * `assets.pictures` must not be the memory the screen itself is drawn with. What cannot be drawn is
 * reported by `drawScreen`, which goes through the same items.
 */
export function drawOutside<Bitmap extends Size>(
  canvas: DrawTarget<NoInfer<Bitmap>>,
  dashboard: Dashboard,
  screen: Screen,
  assets: ScreenAssets<Bitmap>,
  pixelRatio: number,
  part: Box,
): void {
  if (assets.pictures !== undefined) startDrawing(assets.pictures);
  const base = baseSize(dashboard);
  const reaching = base === null ? [] : itemsOutside(base, screen, assets, pixelRatio, part);
  if (base === null || reaching.length === 0) {
    if (canvas.width > 0) canvas.width = 0;
    return;
  }
  canvas.width = part.width;
  canvas.height = part.height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('The browser gave no 2D context for the canvas');
  const { a, b, c, d, e, f } = screenMatrix(base, pixelRatio, part);
  ctx.setTransform(a, b, c, d, e, f);
  for (const { item, path, active } of reaching) renderItem(ctx, base, item, path, active, []);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const inside = backingSize(base, pixelRatio);
  ctx.clearRect(-part.left, -part.top, inside.width, inside.height);
  // Once over everything, so that items that overlap do not show through each other.
  ctx.globalCompositeOperation = 'destination-in';
  ctx.globalAlpha = OUTSIDE_OPACITY;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, part.width, part.height);
}

interface OutsideItem<Bitmap> {
  readonly item: Item;
  readonly path: string;
  readonly active: ActiveAssets<Bitmap>;
}

/** The screen's own items, and those of its layer screens, that show in `part` past an edge. */
function itemsOutside<Bitmap extends Size>(
  base: Size,
  screen: Screen,
  assets: ScreenAssets<Bitmap>,
  pixelRatio: number,
  part: Box,
): OutsideItem<Bitmap>[] {
  const matrix = screenMatrix(base, pixelRatio, part);
  const edges = backingSize(base, pixelRatio);
  const reaches = (bounds: Box): boolean => {
    const { left, top, width, height } = transformedBounds(bounds, matrix);
    const shown = {
      left: Math.max(0, left),
      top: Math.max(0, top),
      right: Math.min(part.width, left + width),
      bottom: Math.min(part.height, top + height),
    };
    if (shown.right <= shown.left || shown.bottom <= shown.top) return false;
    return (
      shown.left < -part.left - ROUNDING ||
      shown.top < -part.top - ROUNDING ||
      shown.right > edges.width - part.left + ROUNDING ||
      shown.bottom > edges.height - part.top + ROUNDING
    );
  };
  return screenLayers(screen, assets, matrix.a, []).flatMap((layer) =>
    (layer.screen.Items ?? []).flatMap((item, index) => {
      const path = String(index);
      const bounds = itemBounds(item, path, layer.assets);
      return bounds !== null && reaches(bounds) ? [{ item, path, active: layer.assets }] : [];
    }),
  );
}
