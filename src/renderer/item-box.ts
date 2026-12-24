// Mirrors SimHub's item template; see docs/format/simhub-item-model.md, "Background and BorderStyle".
import type { BorderStyle, DrawableItemProps } from '../model/dashboard';
import { BORDER_STYLE_DEFAULTS, DRAWABLE_ITEM_DEFAULTS, effective } from '../model/defaults';
import {
  deflate,
  innerShape,
  NO_CORNERS,
  NO_SIDES,
  outerShape,
  plainShape,
  type Corners,
  type RoundedBox,
  type Sides,
} from './border-geometry';
import { cssColor } from './css-color';
import type { Box } from './geometry';
import type { RenderContext } from './render-context';

export type BoxProperties = Pick<DrawableItemProps<string>, 'BackgroundColor' | 'BorderStyle'>;

/** The shapes of an item's box, as its border makes them. */
export interface ItemShape {
  widths: Sides;
  radii: Corners;
  /** What the content is clipped to: the box inside the border widths. */
  content: Box;
  /** The border's outer shape, to which everything is clipped; null without a corner radius. */
  outer: RoundedBox | null;
}

export function itemShape(
  box: Box,
  { BorderStyle: style = {} }: BoxProperties,
  label: string,
  warnings: string[],
): ItemShape {
  const widths = borderWidths(style, label, warnings);
  const radii = cornerRadii(style, label, warnings);
  const hasRadius = Object.values(radii).some((radius) => radius > 0);
  return {
    widths,
    radii,
    content: deflate(box, widths),
    outer: hasRadius ? outerShape(box, widths, radii) : null,
  };
}

/**
 * Draws an item's `BackgroundColor` and `BorderStyle` around its content: background, then
 * `drawContent` clipped to the box inside the border widths, then the border band over it. With
 * any corner radius, all three are clipped to the border's outer shape.
 */
export function drawItemBox(
  ctx: RenderContext,
  box: Box,
  props: BoxProperties,
  label: string,
  warnings: string[],
  drawContent: () => void,
): void {
  const style = props.BorderStyle ?? {};
  const { widths, radii, content, outer } = itemShape(box, props, label, warnings);

  ctx.save();
  if (outer !== null) {
    ctx.beginPath();
    traceRoundedBox(ctx, outer);
    ctx.clip();
  }

  const background = colorOf(
    effective(props, DRAWABLE_ITEM_DEFAULTS, 'BackgroundColor'),
    'BackgroundColor',
    label,
    warnings,
  );
  if (background !== null) {
    ctx.fillStyle = background;
    ctx.beginPath();
    traceRoundedBox(ctx, plainShape(box, radii));
    ctx.fill();
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(content.left, content.top, content.width, content.height);
  ctx.clip();
  drawContent();
  ctx.restore();

  if (Object.values(widths).some((width) => width > 0)) {
    const color = colorOf(
      effective(style, BORDER_STYLE_DEFAULTS, 'BorderColor'),
      'BorderStyle.BorderColor',
      label,
      warnings,
    );
    if (color !== null) {
      ctx.fillStyle = color;
      ctx.beginPath();
      traceRoundedBox(ctx, outerShape(box, widths, radii));
      const inner = innerShape(box, widths, radii);
      if (inner !== null) traceRoundedBox(ctx, inner);
      ctx.fill('evenodd');
    }
  }
  ctx.restore();
}

function borderWidths(style: BorderStyle, label: string, warnings: string[]): Sides {
  const widths = {
    left: effective(style, BORDER_STYLE_DEFAULTS, 'BorderLeft'),
    top: effective(style, BORDER_STYLE_DEFAULTS, 'BorderTop'),
    right: effective(style, BORDER_STYLE_DEFAULTS, 'BorderRight'),
    bottom: effective(style, BORDER_STYLE_DEFAULTS, 'BorderBottom'),
  };
  if (Object.values(widths).some((width) => width < 0)) {
    warnings.push(`${label} has a negative border width; like SimHub, no border is drawn.`);
    return NO_SIDES;
  }
  return widths;
}

function cornerRadii(style: BorderStyle, label: string, warnings: string[]): Corners {
  const radii = {
    topLeft: effective(style, BORDER_STYLE_DEFAULTS, 'RadiusTopLeft'),
    topRight: effective(style, BORDER_STYLE_DEFAULTS, 'RadiusTopRight'),
    bottomRight: effective(style, BORDER_STYLE_DEFAULTS, 'RadiusBottomRight'),
    bottomLeft: effective(style, BORDER_STYLE_DEFAULTS, 'RadiusBottomLeft'),
  };
  if (Object.values(radii).some((radius) => radius < 0)) {
    warnings.push(`${label} has a negative corner radius; like SimHub, no corner is rounded.`);
    return NO_CORNERS;
  }
  return radii;
}

/** The canvas colour; null, with a warning, when the text is not a colour. */
function colorOf(text: string, key: string, label: string, warnings: string[]): string | null {
  const css = cssColor(text);
  if (css === null) {
    warnings.push(`${label} has an invalid ${key} "${text}"; none is painted.`);
  }
  return css;
}

function traceRoundedBox(ctx: RenderContext, shape: RoundedBox): void {
  const { left, top, width, height } = shape.box;
  const right = left + width;
  const bottom = top + height;
  const { topLeft, topRight, bottomRight, bottomLeft } = shape;
  ctx.moveTo(left + topLeft.x, top);
  ctx.lineTo(right - topRight.x, top);
  corner(ctx, right - topRight.x, top + topRight.y, topRight, -Math.PI / 2);
  ctx.lineTo(right, bottom - bottomRight.y);
  corner(ctx, right - bottomRight.x, bottom - bottomRight.y, bottomRight, 0);
  ctx.lineTo(left + bottomLeft.x, bottom);
  corner(ctx, left + bottomLeft.x, bottom - bottomLeft.y, bottomLeft, Math.PI / 2);
  ctx.lineTo(left, top + topLeft.y);
  corner(ctx, left + topLeft.x, top + topLeft.y, topLeft, Math.PI);
  ctx.closePath();
}

/** A clockwise quarter ellipse about (cx, cy) from `start`; a straight line when either radius is 0, as in WPF. */
function corner(
  ctx: RenderContext,
  cx: number,
  cy: number,
  size: { x: number; y: number },
  start: number,
): void {
  const end = start + Math.PI / 2;
  if (size.x === 0 || size.y === 0) {
    ctx.lineTo(cx + size.x * Math.cos(end), cy + size.y * Math.sin(end));
    return;
  }
  ctx.ellipse(cx, cy, size.x, size.y, 0, start, end);
}
