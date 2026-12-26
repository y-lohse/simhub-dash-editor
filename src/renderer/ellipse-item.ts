import type { EllipseItemProps } from '../model/dashboard';
import { cssColor } from './css-color';
import type { Box } from './geometry';
import type { RenderContext } from './render-context';

/**
 * Draws an EllipseItem's ellipse in `box`, with its stroke inside the box; `drawItemBox` draws the
 * background and border around it. See docs/format/simhub-item-model.md, "Seen in SimHub",
 * RectangleItem and EllipseItem.
 */
export function drawEllipseContent(
  ctx: RenderContext,
  box: Box,
  props: EllipseItemProps,
  label: string,
  warnings: string[],
): void {
  // docs/format/simhub-item-model.md, "Background image of an ellipse".
  const picture: unknown = Reflect.get(props, 'EllipseBackgroundImage');
  if (typeof picture === 'string' && picture !== '' && picture !== 'None') {
    warnings.push(
      `${label} has the background image "${picture}" (EllipseBackgroundImage), which the editor does not show.`,
    );
  }
  const fill = paint(props.FillColor, 'FillColor', 'no fill', label, warnings);
  const stroke = paint(props.EllipseColor, 'EllipseColor', 'no stroke', label, warnings);
  if (props.EllipseThickness === undefined) {
    warnings.push(`${label} has no EllipseThickness; no stroke is drawn.`);
  }
  // docs/format/simhub-item-model.md, "Seen in SimHub": RectangleItem, EllipseItem.
  const thickness = stroke === null ? 0 : Math.abs(props.EllipseThickness ?? 0);

  const radiusX = Math.max(0, box.width - thickness) / 2;
  const radiusY = Math.max(0, box.height - thickness) / 2;
  ctx.beginPath();
  ctx.ellipse(
    box.left + box.width / 2,
    box.top + box.height / 2,
    radiusX,
    radiusY,
    0,
    0,
    2 * Math.PI,
  );
  if (fill !== null) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke !== null && thickness > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = thickness;
    ctx.stroke();
  }
}

/** The canvas colour of `text`; null, with a warning saying what is then not drawn, when it is absent or not a colour. */
function paint(
  text: string | undefined,
  key: string,
  consequence: string,
  label: string,
  warnings: string[],
): string | null {
  if (text === undefined) {
    warnings.push(`${label} has no ${key}; ${consequence} is drawn.`);
    return null;
  }
  const css = cssColor(text);
  if (css === null) {
    warnings.push(`${label} has an invalid ${key} "${text}"; ${consequence} is drawn.`);
  }
  return css;
}
