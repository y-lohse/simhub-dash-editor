// A TextItem's shadow, as WPF's DropShadowEffect draws it: docs/format/simhub-item-model.md,
// "Text shadow".
import type { TextItemProps } from '../model/dashboard';
import { effective, TEXT_ITEM_DEFAULTS } from '../model/defaults';
import { parseColor, type Color } from '../model/color';
import { rgba } from './css-color';
import { transformedBounds, type Box } from './geometry';
import type { RenderContext } from './render-context';
import type { ScreenAssets, ScreenContext } from './render-screen';

export interface TextShadow {
  /** A canvas colour, already darkened. */
  color: string;
  /** Offset and blur radius in base pixels. */
  dx: number;
  dy: number;
  radius: number;
}

/** WPF's largest blur radius. */
const MAX_RADIUS = 100;
/** The standard deviation of WPF's Gaussian kernel, per unit of blur radius. */
const SIGMA_PER_RADIUS = 1 / 3;

/** The item's shadow; null when it has none. */
export function textShadow(
  props: TextItemProps,
  label: string,
  warnings: string[],
): TextShadow | null {
  const depth = effective(props, TEXT_ITEM_DEFAULTS, 'ShadowDepth');
  const radius = Math.min(
    MAX_RADIUS,
    Math.max(0, effective(props, TEXT_ITEM_DEFAULTS, 'ShadowBlur')),
  );
  if (depth === 0 && radius === 0) return null;
  const text = effective(props, TEXT_ITEM_DEFAULTS, 'ShadowColor');
  const color = parseColor(text);
  if (color === null) {
    warnings.push(`${label} has an invalid ShadowColor "${text}"; no shadow is drawn.`);
    return null;
  }
  const angle = (effective(props, TEXT_ITEM_DEFAULTS, 'ShadowDirection') * Math.PI) / 180;
  return {
    color: rgba(darkened(color)),
    dx: depth * Math.cos(angle),
    dy: -depth * Math.sin(angle),
    radius,
  };
}

/** WPF hands the effect the colour in linear light and no alpha; it is written as sRGB. */
function darkened({ r, g, b }: Color): Color {
  const linear = (channel: number) => {
    const value = channel / 255;
    const light = value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    return Math.round(light * 255);
  };
  return { a: 255, r: linear(r), g: linear(g), b: linear(b) };
}

/**
 * Draws the shadow of what `paint` draws inside `box`, without drawing that itself. The shadow is
 * of everything `paint` draws taken together, and follows the context's transform and clip.
 */
export function drawShadow<Bitmap>(
  ctx: ScreenContext<Bitmap>,
  box: Box,
  shadow: TextShadow,
  createSurface: ScreenAssets<Bitmap>['createSurface'],
  paint: (target: RenderContext) => void,
): void {
  const matrix = ctx.getTransform();
  const { a, b, c, d, e, f } = matrix;
  // Canvas shadows ignore the transform: offset and blur are given in canvas pixels.
  const offsetX = a * shadow.dx + c * shadow.dy;
  const offsetY = b * shadow.dx + d * shadow.dy;
  const sigma = shadow.radius * Math.sqrt(Math.abs(a * d - b * c)) * SIGMA_PER_RADIUS;
  const reach = Math.ceil(3 * sigma);

  // Only the part whose shadow can fall in the box, on the canvas.
  const bounds = transformedBounds(box, matrix);
  const span = (start: number, size: number, offset: number, canvas: number) => {
    const from = Math.floor(Math.max(start - offset, -offset) - reach);
    const to = Math.ceil(Math.min(start + size - offset, canvas - offset) + reach);
    return { from, length: to - from };
  };
  const x = span(bounds.left, bounds.width, offsetX, ctx.canvas.width);
  const y = span(bounds.top, bounds.height, offsetY, ctx.canvas.height);
  if (!(x.length > 0 && y.length > 0)) return;

  const surface = createSurface(x.length, y.length);
  surface.ctx.setTransform(a, b, c, d, e - x.from, f - y.from);
  paint(surface.ctx);

  // The surface is drawn past the canvas's right edge, so that only its shadow lands on it.
  const away = ctx.canvas.width + reach - x.from;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.shadowColor = shadow.color;
  // A canvas blurs with a standard deviation of half its `shadowBlur`.
  ctx.shadowBlur = 2 * sigma;
  ctx.shadowOffsetX = offsetX - away;
  ctx.shadowOffsetY = offsetY;
  ctx.drawImage(surface.bitmap, x.from + away, y.from, x.length, y.length);
  ctx.restore();
}
