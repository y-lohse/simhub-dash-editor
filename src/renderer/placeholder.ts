import type { Box } from './geometry';
import type { RenderContext } from './render-context';

const PLACEHOLDER_COLOR = '#ff00ff';
const LABEL_FONT_SIZE = 12;

/** Outlined box with the item type, for items without a renderer, so nothing goes missing silently. */
export function drawPlaceholder(ctx: RenderContext, box: Box, typeName: string): void {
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
  ctx.fillText(typeName, box.left + 3, box.top + 3);
  ctx.restore();
}
