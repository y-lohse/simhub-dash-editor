import type { GradientItemProps } from '../model/dashboard';
import { parseBrush } from '../model/parse-brush';
import { rgba } from './css-color';
import type { Box } from './geometry';
import type { RenderContext } from './render-context';

export function drawGradientContent(
  ctx: RenderContext,
  box: Box,
  color: GradientItemProps['Color'],
): string | null {
  const parsed = parseBrush(color);
  if ('error' in parsed) return parsed.error;
  const { brush } = parsed;
  const { left, top, width, height } = box;
  let fill: string | CanvasGradient;

  if (brush.kind === 'SolidColorBrush') {
    fill = rgba(brush.color);
  } else {
    const [first, second] = brush.stops;
    if (first === undefined) return null;
    if (second === undefined) {
      fill = rgba(first.color);
    } else {
      if (brush.spreadMethod !== 'Pad') return `unsupported spread method ${brush.spreadMethod}`;
      if (width === 0 || height === 0) return null;
      const relative = brush.mappingMode === 'RelativeToBoundingBox';
      const x0 = left + brush.startPoint.x * (relative ? width : 1);
      const y0 = top + brush.startPoint.y * (relative ? height : 1);
      const x1 = left + brush.endPoint.x * (relative ? width : 1);
      const y1 = top + brush.endPoint.y * (relative ? height : 1);
      if (![x0, y0, x1, y1].every((value) => Number.isFinite(Math.fround(value)))) {
        return 'gradient points are outside the canvas coordinate range';
      }
      if (Math.fround(x0) === Math.fround(x1) && Math.fround(y0) === Math.fround(y1)) {
        return 'coincident gradient points';
      }
      const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
      for (const stop of brush.stops) gradient.addColorStop(stop.offset, rgba(stop.color));
      fill = gradient;
    }
  }

  ctx.save();
  ctx.globalAlpha *= brush.opacity;
  ctx.fillStyle = fill;
  ctx.fillRect(left, top, width, height);
  ctx.restore();
  return null;
}
