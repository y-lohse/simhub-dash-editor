// What of a screen's items lies outside its edges: docs/decisions/0045-items-outside-the-screen.md.
import type { Dashboard, Item, Screen } from '../model/dashboard';
import { screenMatrix, type DrawTarget } from './draw-screen';
import { backingSize, transformedBounds, unionBox, type Box, type Size } from './geometry';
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
/** A turned item that ends at the edge can pass it by a rounding error, in device pixels. */
const ROUNDING = 0.01;

/**
 * Draws on `canvas` what the items show outside the screen's edges, faded, and nothing inside them.
 * `area` is where that is seen, in device pixels from the screen's top-left corner. The canvas
 * becomes the part of it that is returned; null, and an empty canvas, when no item shows there.
 * `assets.pictures` must not be the memory the screen itself is drawn with. What cannot be drawn is
 * reported by `drawScreen`, which goes through the same items.
 */
export function drawOutside<Bitmap extends Size>(
  canvas: DrawTarget<NoInfer<Bitmap>>,
  dashboard: Dashboard,
  screen: Screen,
  assets: ScreenAssets<Bitmap>,
  pixelRatio: number,
  area: Box,
): Box | null {
  if (assets.pictures !== undefined) startDrawing(assets.pictures);
  const base = baseSize(dashboard);
  const items = base === null ? [] : itemsOutside(base, screen, assets, pixelRatio, area);
  const part = items.reduce<Box | null>((all, { shown }) => unionBox(all, shown), null);
  if (base === null || part === null) {
    if (canvas.width > 0) canvas.width = 0;
    return null;
  }
  canvas.width = part.width;
  canvas.height = part.height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('The browser gave no 2D context for the canvas');
  const { a, b, c, d, e, f } = screenMatrix(base, pixelRatio, part);
  ctx.setTransform(a, b, c, d, e, f);
  for (const { item, path, active } of items) renderItem(ctx, base, item, path, active, []);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const inside = backingSize(base, pixelRatio);
  ctx.clearRect(-part.left, -part.top, inside.width, inside.height);
  // Once over everything, so that items that overlap do not show through each other.
  ctx.globalCompositeOperation = 'destination-in';
  ctx.globalAlpha = OUTSIDE_OPACITY;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, part.width, part.height);
  return part;
}

interface OutsideItem<Bitmap> {
  readonly item: Item;
  readonly path: string;
  readonly active: ActiveAssets<Bitmap>;
  /** The box around it in the area, on whole device pixels. */
  readonly shown: Box;
}

/** The screen's own items, and those of its layer screens, that show in `area` past an edge. */
function itemsOutside<Bitmap extends Size>(
  base: Size,
  screen: Screen,
  assets: ScreenAssets<Bitmap>,
  pixelRatio: number,
  area: Box,
): OutsideItem<Bitmap>[] {
  const matrix = screenMatrix(base, pixelRatio, { left: 0, top: 0, width: 0, height: 0 });
  const inside = backingSize(base, pixelRatio);
  return screenLayers(screen, assets, matrix.a, []).flatMap((layer) =>
    (layer.screen.Items ?? []).flatMap((item, index) => {
      const path = String(index);
      const bounds = itemBounds(item, path, layer.assets);
      const shown =
        bounds === null ? null : shownOutside(transformedBounds(bounds, matrix), inside, area);
      return shown === null ? [] : [{ item, path, active: layer.assets, shown }];
    }),
  );
}

/** The part of `bounds` in `area`, on whole pixels; null when it lies inside the screen. */
function shownOutside(bounds: Box, inside: Size, area: Box): Box | null {
  const left = Math.max(area.left, bounds.left);
  const top = Math.max(area.top, bounds.top);
  const right = Math.min(area.left + area.width, bounds.left + bounds.width);
  const bottom = Math.min(area.top + area.height, bounds.top + bounds.height);
  if (right <= left || bottom <= top) return null;
  const reaches =
    left < -ROUNDING ||
    top < -ROUNDING ||
    right > inside.width + ROUNDING ||
    bottom > inside.height + ROUNDING;
  if (!reaches) return null;
  const from = { left: Math.floor(left), top: Math.floor(top) };
  return { ...from, width: Math.ceil(right) - from.left, height: Math.ceil(bottom) - from.top };
}
