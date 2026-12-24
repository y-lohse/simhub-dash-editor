// Editing a GradientItem's brush, keeping every other key and the key order
// (docs/format/simhub-item-model.md, "GradientItem").
import { formatColor, parseColor, type Color } from './color';
import type { Item, JsonObject, JsonValue } from './dashboard';
import { parseBrush } from './parse-brush';

export const MIN_GRADIENT_STOPS = 2;

const BRUSH = 'LinearGradientBrush';
const STOPS = 'LinearGradientBrush.GradientStops';

/** The directions offered, as the `@StartPoint` and `@EndPoint` written for each. */
export const GRADIENT_DIRECTIONS = [
  { label: 'Left to right', start: '0,0', end: '1,0' },
  { label: 'Right to left', start: '1,0', end: '0,0' },
  { label: 'Top to bottom', start: '0.5,0', end: '0.5,1' },
  { label: 'Bottom to top', start: '0.5,1', end: '0.5,0' },
  { label: 'Diagonal down', start: '0,0', end: '1,1' },
  { label: 'Diagonal up', start: '0,1', end: '1,0' },
] as const;

export interface EditableStop {
  readonly offset: number;
  /** `#AARRGGBB`. */
  readonly color: string;
}

export type ReadGradient =
  | { readonly problem: string }
  | {
      /** The label of the direction drawn; else the two points as they are. */
      readonly direction: string;
      /** In the order of the file, which the functions below count in. */
      readonly stops: readonly EditableStop[];
    };

export function readGradient(color: JsonObject): ReadGradient {
  const parsed = parseBrush(color);
  if ('error' in parsed) return { problem: parsed.error };
  const { brush } = parsed;
  if (brush.kind !== BRUSH) return { problem: `brush type ${brush.kind}` };
  if (brush.stops.length >= 2 && brush.spreadMethod !== 'Pad') {
    return { problem: `spread method ${brush.spreadMethod}` };
  }
  const { startPoint: a, endPoint: b } = brush;
  if (a.x === b.x && a.y === b.y) return { problem: 'coincident gradient points' };
  return {
    direction: directionLabel(brush.mappingMode === 'RelativeToBoundingBox', a, b),
    stops: rawStops(color).map(stopOf),
  };
}

export function withStop(
  color: JsonObject,
  index: number,
  change: Partial<EditableStop>,
): JsonObject {
  const stops = rawStops(color);
  const stop = stops[index];
  if (stop === undefined) return color;
  const next = { ...stop };
  if (change.offset !== undefined && change.offset !== Number(stop['@Offset'])) {
    next['@Offset'] = String(change.offset);
  }
  if (change.color !== undefined) next['@Color'] = change.color;
  if (next['@Offset'] === stop['@Offset'] && next['@Color'] === stop['@Color']) return color;
  return withStops(color, stops.with(index, next));
}

export function withoutStop(color: JsonObject, index: number): JsonObject {
  const stops = rawStops(color);
  if (stops.length <= MIN_GRADIENT_STOPS || stops[index] === undefined) return color;
  return withStops(color, stops.toSpliced(index, 1));
}

/** With one more stop, halfway across the widest gap and of the colour drawn there. */
export function withNewStop(color: JsonObject): JsonObject {
  const stops = rawStops(color);
  const sorted = stops.map(stopOf).sort((a, b) => a.offset - b.offset);
  const added = newStop(sorted);
  const before = stops.findIndex((stop) => Number(stop['@Offset']) > added.offset);
  return withStops(
    color,
    stops.toSpliced(before < 0 ? stops.length : before, 0, {
      '@Color': added.color,
      '@Offset': String(added.offset),
    }),
  );
}

export function withDirection(color: JsonObject, label: string): JsonObject {
  const direction = GRADIENT_DIRECTIONS.find((candidate) => candidate.label === label);
  const brush = color[BRUSH];
  const read = readGradient(color);
  if (direction === undefined || !isObject(brush) || 'problem' in read) return color;
  if (read.direction === label) return color;
  const next: JsonObject = { ...brush, '@StartPoint': direction.start, '@EndPoint': direction.end };
  // The points offered are shares of the box.
  if (next['@MappingMode'] === 'Absolute') next['@MappingMode'] = 'RelativeToBoundingBox';
  return { ...color, [BRUSH]: next };
}

/** The item with its brush changed by `update`; the item itself when nothing changes. */
export function withBrush<I extends Item>(item: I, update: (color: JsonObject) => JsonObject): I {
  if (item.kind !== 'GradientItem' || item.props.Color === undefined) return item;
  const Color = update(item.props.Color);
  return Color === item.props.Color ? item : { ...item, props: { ...item.props, Color } };
}

interface Point {
  x: number;
  y: number;
}

/** A level or upright gradient looks the same wherever its points are across it. */
function directionLabel(relative: boolean, a: Point, b: Point): string {
  const along = (from: number, to: number) =>
    (from === 0 && to === 1) || (from === 1 && to === 0) ? (from === 0 ? 1 : -1) : 0;
  const x = along(a.x, b.x);
  const y = along(a.y, b.y);
  let found: number | undefined;
  if (relative) {
    if (x !== 0 && a.y === b.y) found = x > 0 ? 0 : 1;
    else if (y !== 0 && a.x === b.x) found = y > 0 ? 2 : 3;
    else if (x === 1 && y === 1) found = 4;
    else if (x === 1 && y === -1) found = 5;
  }
  return (
    GRADIENT_DIRECTIONS[found ?? -1]?.label ??
    `Custom: ${String(a.x)},${String(a.y)} to ${String(b.x)},${String(b.y)}`
  );
}

function newStop(sorted: readonly EditableStop[]): EditableStop {
  const [first] = sorted;
  if (first === undefined) return { offset: 0, color: '#FFFFFFFF' };
  if (sorted.length === 1) return { offset: first.offset === 1 ? 0 : 1, color: first.color };
  let low = first;
  let high = first;
  for (const [index, stop] of sorted.slice(1).entries()) {
    const previous = sorted[index] ?? first;
    if (stop.offset - previous.offset > high.offset - low.offset) [low, high] = [previous, stop];
  }
  return {
    offset: Number(((low.offset + high.offset) / 2).toFixed(4)),
    color: halfway(low.color, high.color),
  };
}

function halfway(first: string, second: string): string {
  const a = parseColor(first);
  const b = parseColor(second);
  if (a === null || b === null) return first;
  const mean = (channel: keyof Color) => Math.round((a[channel] + b[channel]) / 2);
  return formatColor({ a: mean('a'), r: mean('r'), g: mean('g'), b: mean('b') });
}

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `parseBrush` has checked that both are strings. */
function stopOf(stop: JsonObject): EditableStop {
  const color = stop['@Color'];
  return { offset: Number(stop['@Offset']), color: typeof color === 'string' ? color : '' };
}

/** The stops as written; SimHub writes a single one as an object, not as a list. */
function rawStops(color: JsonObject): JsonObject[] {
  const brush = color[BRUSH];
  const container = isObject(brush) ? brush[STOPS] : undefined;
  const stops = isObject(container) ? container.GradientStop : undefined;
  if (stops === undefined) return [];
  return (Array.isArray(stops) ? stops : [stops]).filter(isObject);
}

function withStops(color: JsonObject, stops: JsonObject[]): JsonObject {
  const brush = color[BRUSH];
  if (!isObject(brush)) return color;
  const container = brush[STOPS];
  const [only] = stops;
  return {
    ...color,
    [BRUSH]: {
      ...brush,
      [STOPS]: {
        ...(isObject(container) ? container : {}),
        GradientStop: stops.length === 1 && only !== undefined ? only : stops,
      },
    },
  };
}
