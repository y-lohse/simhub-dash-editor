import type { ArcGaugeItemProps } from '../model/dashboard';
import { ARC_GAUGE_ITEM_DEFAULTS, effective } from '../model/defaults';
import { cssColor } from './css-color';
import type { Box } from './geometry';
import type { RenderContext } from './render-context';

// Everything drawn here: docs/format/simhub-item-model.md, ArcGaugeItem.

/** The share of the arc that is filled, from 0 to 1; `steps` above 0 rounds it down to a step. */
export function sweepFraction(
  value: number,
  minimum: number,
  maximum: number,
  steps: number,
): number {
  const span = maximum - minimum;
  if (span === 0) return 0;
  const parts = steps > 0 ? steps : 1;
  // Multiplied before dividing, so that a value on a step stays on it.
  const reached = Math.min(parts, Math.max(0, ((value - minimum) * parts) / span));
  return (steps > 0 ? Math.floor(reached) : reached) / parts;
}

/**
 * The filled and unfilled arcs in degrees, clockwise from 12 o'clock, as SimHub saves them in
 * `ValueSweep`, `BackgroundStartAngle` and `BackgroundSweep`.
 */
export function arcSweeps(
  start: number,
  sweep: number,
  counterClockwise: boolean,
  fraction: number,
): { valueSweep: number; backgroundStart: number; backgroundSweep: number } {
  const turn = Math.min(360, Math.max(-360, counterClockwise ? -sweep : sweep));
  const valueSweep = turn * fraction;
  return { valueSweep, backgroundStart: start + valueSweep, backgroundSweep: turn - valueSweep };
}

/**
 * Draws an ArcGaugeItem's arcs in `box`: the rest of the full circle, the unfilled arc, then the
 * filled one.
 * `drawItemBox` draws the background and border around them.
 */
export function drawArcGaugeContent(
  ctx: RenderContext,
  box: Box,
  props: ArcGaugeItemProps,
  label: string,
  warnings: string[],
): void {
  for (const [key, value] of Object.entries(props)) {
    if (/image/i.test(key) && typeof value === 'string' && value !== '' && value !== 'None') {
      warnings.push(`${label} has ${key} "${value}", an image which is not drawn yet.`);
    }
  }

  const { SweepStartAngle: start, SweepAngle: sweep, ArcThickness: thickness } = props;
  if (start === undefined || sweep === undefined || thickness === undefined) {
    const missing = (['SweepStartAngle', 'SweepAngle', 'ArcThickness'] as const).filter(
      (key) => props[key] === undefined,
    );
    warnings.push(`${label} has no ${missing.join(', ')}; no arc is drawn.`);
    return;
  }
  if (thickness < 0) {
    warnings.push(`${label} has a negative ArcThickness ${String(thickness)}; no arc is drawn.`);
    return;
  }

  const flag = (key: 'SweepAngleCounterClockWise' | 'UseEllipse' | 'CompleteCircleEnabled') => {
    if (props[key] === undefined) warnings.push(`${label} has no ${key}; it is drawn as off.`);
    return props[key] === true;
  };
  const counterClockwise = flag('SweepAngleCounterClockWise');
  const ellipse = flag('UseEllipse');
  const complete = flag('CompleteCircleEnabled');

  const { Value: value, SweepMinValue: minimum, SweepMaxValue: maximum } = props;
  let fraction = 0;
  if (value === undefined || minimum === undefined || maximum === undefined) {
    const missing = (['Value', 'SweepMinValue', 'SweepMaxValue'] as const).filter(
      (key) => props[key] === undefined,
    );
    warnings.push(`${label} has no ${missing.join(', ')}; no filled arc is drawn.`);
  } else {
    const steps = effective(props, ARC_GAUGE_ITEM_DEFAULTS, 'SweepRangeSteps');
    fraction = sweepFraction(value, minimum, maximum, steps);
  }
  const arcs = arcSweeps(start, sweep, counterClockwise, fraction);

  const diameter = Math.min(box.width, box.height);
  const radiusX = (ellipse ? box.width : diameter) / 2;
  const radiusY = (ellipse ? box.height : diameter) / 2;
  const width = Math.min(thickness, radiusX, radiusY);
  const stroke = (
    key: 'CompleteCircleColor' | 'SweepBackgroundColor' | 'SweepColor',
    from: number,
    turn: number,
  ) => {
    const text = props[key];
    if (text === undefined) {
      warnings.push(`${label} has no ${key}; that arc is not drawn.`);
      return;
    }
    const color = cssColor(text);
    if (color === null) {
      warnings.push(`${label} has an invalid ${key} "${text}"; that arc is not drawn.`);
      return;
    }
    if (turn === 0 || width <= 0) return;
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const [start, end] = [radians(from), radians(from + turn)];
    ctx.beginPath();
    if (radiusX === radiusY) {
      ctx.ellipse(x, y, radiusX - width / 2, radiusY - width / 2, 0, start, end, turn < 0);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
      return;
    }
    // A stroke would cut an ellipse's arc square to it, which SimHub does not.
    ctx.ellipse(x, y, radiusX, radiusY, 0, start, end, turn < 0);
    ctx.ellipse(x, y, radiusX - width, radiusY - width, 0, end, start, turn > 0);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  if (complete) {
    // Only the part of the ring outside the sweep.
    const turn = arcs.valueSweep + arcs.backgroundSweep;
    stroke('CompleteCircleColor', start + turn, (turn < 0 ? -360 : 360) - turn);
  }
  stroke('SweepBackgroundColor', arcs.backgroundStart, arcs.backgroundSweep);
  if (value !== undefined && minimum !== undefined && maximum !== undefined) {
    stroke('SweepColor', start, arcs.valueSweep);
  }
}

/** The canvas angle of `degrees` clockwise from 12 o'clock. */
function radians(degrees: number): number {
  return ((degrees - 90) * Math.PI) / 180;
}
