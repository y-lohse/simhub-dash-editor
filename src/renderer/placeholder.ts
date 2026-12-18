import type { Box, Size } from './geometry';
import type { RenderContext } from './render-context';

const PLACEHOLDER_COLOR = '#ff00ff';
const LABEL_FONT_SIZE = 12;
const LABEL_INSET = 3;

export function placeholderBounds(box: Box): Box {
  // The inset outline still occupies one unit when either side is narrower than its stroke.
  return { ...box, width: Math.max(1, box.width), height: Math.max(1, box.height) };
}

/**
 * Outlined box with the item type, for items without a renderer, so nothing goes missing silently.
 * The label starts at the box's top-left corner, moved into the base area when that corner is off
 * screen (in the item's own coordinates, so only exactly for unrotated items).
 */
export function drawPlaceholder(ctx: RenderContext, base: Size, box: Box, typeName: string): void {
  ctx.save();
  ctx.strokeStyle = PLACEHOLDER_COLOR;
  ctx.lineWidth = 1;
  // Half a pixel in, so the 1 px line stays inside the box and lands on whole pixels at scale 1.
  ctx.strokeRect(
    box.left + 0.5,
    box.top + 0.5,
    Math.max(0, box.width - 1),
    Math.max(0, box.height - 1),
  );
  ctx.beginPath();
  ctx.rect(box.left, box.top, box.width, box.height);
  ctx.clip();
  ctx.fillStyle = PLACEHOLDER_COLOR;
  ctx.font = `${String(LABEL_FONT_SIZE)}px sans-serif`;
  ctx.textBaseline = 'top';
  const left = Math.min(Math.max(box.left, 0), base.width);
  const top = Math.min(Math.max(box.top, 0), base.height);
  ctx.fillText(typeName, left + LABEL_INSET, top + LABEL_INSET);
  ctx.restore();
}
