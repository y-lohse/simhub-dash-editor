import type { LinearGaugeItemProps } from '../model/dashboard';
import { cssColor } from './css-color';
import type { Box } from './geometry';
import type { LoadedImage } from './images';
import type { ImageDrawing, RenderContext } from './render-context';

export type GaugeOrientation = 'Horizontal' | 'Vertical';
/** `LeftOrBottom` is the left end of a horizontal gauge and the bottom of a vertical one. */
export type GaugeAlignment = 'LeftOrBottom' | 'Center' | 'RightOrTop';

// Indexed by the number the file stores: docs/format/simhub-item-model.md, "Seen in SimHub", LinearGaugeItem.
const ORIENTATIONS: readonly GaugeOrientation[] = ['Horizontal', 'Vertical'];
const ALIGNMENTS: readonly GaugeAlignment[] = ['LeftOrBottom', 'Center', 'RightOrTop'];

// Keys whose default is unknown (docs/format/simhub-item-model.md, "Defaults of omitted keys").
const REQUIRED_KEYS = [
  'Value',
  'Minimum',
  'Maximum',
  'Steps',
  'GaugeOrientation',
  'GaugeAlignment',
  'UseAlternateStyle',
] as const;

/**
 * The share of the gauge that is filled, from 0 to 1. With `steps` above 0 it is rounded to a
 * whole number of steps.
 */
export function fillFraction(
  value: number,
  minimum: number,
  maximum: number,
  steps: number,
): number {
  const span = maximum - minimum;
  if (span === 0) return 0;
  if (steps > 0) {
    // Multiplied before dividing, so that 35 of 0..100 in 10 steps is exactly 3.5, not 3.4999….
    const reached = clamp(((value - minimum) * steps) / span, 0, steps);
    return roundHalfToEven(reached) / steps;
  }
  return clamp((value - minimum) / span, 0, 1);
}

/** The part of `box` a fill of `fraction` covers; a vertical gauge's `LeftOrBottom` fills from the bottom. */
export function fillBox(
  box: Box,
  orientation: GaugeOrientation,
  alignment: GaugeAlignment,
  fraction: number,
): Box {
  const along = orientation === 'Horizontal' ? box.width : box.height;
  const length = along * fraction;
  const free = along - length;
  const fromStart = alignment === 'LeftOrBottom' ? 0 : alignment === 'Center' ? free / 2 : free;
  if (orientation === 'Horizontal') {
    return { left: box.left + fromStart, top: box.top, width: length, height: box.height };
  }
  return { left: box.left, top: box.top + free - fromStart, width: box.width, height: length };
}

/**
 * Draws a LinearGaugeItem's content in `box`: the `BackgroundImage` stretched over it, the gauge
 * colour over the filled part, then the `GaugeImage`, stretched over the whole box and clipped to
 * that part. `drawItemBox` draws the background and border around it. A gauge missing a key, or
 * with a value outside the enums, has no fill and a warning.
 */
export function drawGaugeContent<Bitmap>(
  ctx: RenderContext & ImageDrawing<Bitmap>,
  box: Box,
  props: LinearGaugeItemProps,
  images: ReadonlyMap<string, LoadedImage<Bitmap>>,
  label: string,
  warnings: string[],
): void {
  if (props.AutoSize === true) {
    warnings.push(
      `${label} has AutoSize, which is not supported yet; it is drawn in its written box.`,
    );
  }
  const background = namedImage(props.BackgroundImage, images, 'it', label, warnings);
  const image = namedImage(props.GaugeImage, images, 'its fill', label, warnings);
  if (background !== undefined) {
    ctx.drawImage(background.bitmap, box.left, box.top, box.width, box.height);
  }

  const settings = readSettings(props, label, warnings);
  if (settings === null) return;
  const fraction = fillFraction(settings.value, settings.minimum, settings.maximum, settings.steps);
  if (fraction === 0) return;

  const fill = fillBox(box, settings.orientation, settings.alignment, fraction);
  ctx.fillStyle = settings.color;
  ctx.fillRect(fill.left, fill.top, fill.width, fill.height);
  if (image !== undefined) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(fill.left, fill.top, fill.width, fill.height);
    ctx.clip();
    ctx.drawImage(image.bitmap, box.left, box.top, box.width, box.height);
    ctx.restore();
  }
}

/** The loaded image called `name`; SimHub writes "None" for no image. */
function namedImage<Bitmap>(
  name: string | undefined,
  images: ReadonlyMap<string, LoadedImage<Bitmap>>,
  drawnWithout: string,
  label: string,
  warnings: string[],
): LoadedImage<Bitmap> | undefined {
  if (name === undefined || name === '') return undefined;
  const image = images.get(name);
  if (image === undefined && name !== 'None') {
    warnings.push(
      `${label} shows image "${name}", which is not loaded (see the dashboard's warnings); ${drawnWithout} is drawn without it.`,
    );
  }
  return image;
}

interface GaugeSettings {
  value: number;
  minimum: number;
  maximum: number;
  steps: number;
  orientation: GaugeOrientation;
  alignment: GaugeAlignment;
  /** Canvas colour of the fill: `AlternateGaugeColor` with `UseAlternateStyle`, else `GaugeColor`. */
  color: string;
}

function readSettings(
  props: LinearGaugeItemProps,
  label: string,
  warnings: string[],
): GaugeSettings | null {
  const colorKey = props.UseAlternateStyle === true ? 'AlternateGaugeColor' : 'GaugeColor';
  const colorText = props[colorKey];
  const {
    Value: value,
    Minimum: minimum,
    Maximum: maximum,
    Steps: steps,
    GaugeOrientation: orientationNumber,
    GaugeAlignment: alignmentNumber,
  } = props;
  if (
    value === undefined ||
    minimum === undefined ||
    maximum === undefined ||
    steps === undefined ||
    orientationNumber === undefined ||
    alignmentNumber === undefined ||
    props.UseAlternateStyle === undefined ||
    colorText === undefined
  ) {
    const keys: (keyof LinearGaugeItemProps)[] = [...REQUIRED_KEYS, colorKey];
    const missing = keys.filter((key) => props[key] === undefined);
    warnings.push(`${label} has no ${missing.join(', ')}; no fill is drawn.`);
    return null;
  }

  const orientation = ORIENTATIONS[orientationNumber];
  const alignment = ALIGNMENTS[alignmentNumber];
  const color = cssColor(colorText);
  if (orientation === undefined) {
    warnings.push(
      `${label} has GaugeOrientation ${String(orientationNumber)}, which is not 0 or 1; no fill is drawn.`,
    );
  }
  if (alignment === undefined) {
    warnings.push(
      `${label} has GaugeAlignment ${String(alignmentNumber)}, which is not 0, 1 or 2; no fill is drawn.`,
    );
  }
  if (color === null) {
    warnings.push(`${label} has an invalid ${colorKey} "${colorText}"; no fill is drawn.`);
  }
  if (orientation === undefined || alignment === undefined || color === null) return null;
  return { value, minimum, maximum, steps, orientation, alignment, color };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** .NET's `Math.Round`: a half goes to the even neighbour. */
function roundHalfToEven(value: number): number {
  const floor = Math.floor(value);
  const rest = value - floor;
  if (rest < 0.5) return floor;
  if (rest > 0.5) return floor + 1;
  return floor % 2 === 0 ? floor : floor + 1;
}
