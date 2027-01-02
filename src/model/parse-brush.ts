import { parseColor, type Color } from './color';

interface Point {
  x: number;
  y: number;
}

interface GradientStop {
  offset: number;
  color: Color;
}

interface LinearGradientBrush {
  kind: 'LinearGradientBrush';
  startPoint: Point;
  endPoint: Point;
  mappingMode: 'RelativeToBoundingBox' | 'Absolute';
  spreadMethod: 'Pad' | 'Reflect' | 'Repeat';
  opacity: number;
  stops: GradientStop[];
}

interface SolidColorBrush {
  kind: 'SolidColorBrush';
  color: Color;
  opacity: number;
}

type BrushResult = { brush: LinearGradientBrush | SolidColorBrush } | { error: string };

const STOPS_ELEMENT = 'LinearGradientBrush.GradientStops';
const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decimal(value: unknown): number | undefined {
  if (typeof value !== 'string' || !DECIMAL.test(value.trim())) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function point(value: unknown): Point | undefined {
  if (typeof value !== 'string') return undefined;
  const [first, second, ...rest] = value.split(',');
  const x = decimal(first);
  const y = decimal(second);
  return x === undefined || y === undefined || rest.length !== 0 ? undefined : { x, y };
}

function unknownKey(node: Record<string, unknown>, known: string[]): string | undefined {
  return Object.keys(node).find(
    (key) => key !== '@xmlns' && !key.startsWith('@xmlns:') && !known.includes(key),
  );
}

function gradientStops(value: unknown): { stops: GradientStop[] } | { error: string } {
  if (value === undefined || value === null || value === '') return { stops: [] };
  if (!object(value)) return { error: `invalid ${STOPS_ELEMENT}` };
  const extra = unknownKey(value, ['GradientStop']);
  if (extra !== undefined) return { error: `unsupported ${STOPS_ELEMENT} property ${extra}` };
  const raw = value.GradientStop;
  if (raw === undefined) return { stops: [] };

  const stops: GradientStop[] = [];
  for (const [index, stop] of (Array.isArray(raw) ? raw : [raw]).entries()) {
    const label = `GradientStop ${String(index + 1)}`;
    if (!object(stop)) return { error: `invalid ${label}` };
    const extra = unknownKey(stop, ['@Offset', '@Color']);
    if (extra !== undefined) return { error: `unsupported ${label} property ${extra}` };
    const offset = decimal(stop['@Offset']);
    if (offset === undefined) return { error: `missing or invalid ${label} @Offset` };
    if (offset < 0 || offset > 1) return { error: `unsupported ${label} @Offset outside 0–1` };
    const color = typeof stop['@Color'] === 'string' ? parseColor(stop['@Color']) : null;
    if (color === null) return { error: `missing or invalid ${label} @Color` };
    stops.push({ offset, color });
  }
  return { stops: stops.sort((a, b) => a.offset - b.offset) };
}

/** Reads a drawing view of the brush without changing the JSON used for export. */
export function parseBrush(value: unknown): BrushResult {
  if (!object(value)) return { error: 'missing or invalid brush' };
  const [kind, ...extraKinds] = Object.keys(value);
  if (kind === undefined || extraKinds.length !== 0) return { error: 'expected one brush type' };
  if (kind !== 'LinearGradientBrush' && kind !== 'SolidColorBrush') {
    return { error: `unsupported brush type ${kind}` };
  }
  const node = value[kind];
  if (!object(node)) return { error: `invalid ${kind}` };
  const opacity = node['@Opacity'] === undefined ? 1 : decimal(node['@Opacity']);
  if (opacity === undefined || opacity < 0 || opacity > 1) {
    return { error: 'invalid brush @Opacity (expected 0–1)' };
  }
  if (kind === 'SolidColorBrush') {
    const extra = unknownKey(node, ['@Color', '@Opacity']);
    if (extra !== undefined) return { error: `unsupported ${kind} property ${extra}` };
    const color = typeof node['@Color'] === 'string' ? parseColor(node['@Color']) : null;
    return color === null
      ? { error: 'missing or invalid SolidColorBrush @Color' }
      : { brush: { kind, color, opacity } };
  }

  const extra = unknownKey(node, [
    '@StartPoint',
    '@EndPoint',
    '@MappingMode',
    '@SpreadMethod',
    '@Opacity',
    '@ColorInterpolationMode',
    STOPS_ELEMENT,
  ]);
  if (extra !== undefined) return { error: `unsupported ${kind} property ${extra}` };
  const interpolation = node['@ColorInterpolationMode'];
  if (interpolation !== undefined && interpolation !== 'SRgbLinearInterpolation') {
    return { error: 'unsupported @ColorInterpolationMode' };
  }
  const startPoint =
    node['@StartPoint'] === undefined ? { x: 0, y: 0 } : point(node['@StartPoint']);
  const endPoint = node['@EndPoint'] === undefined ? { x: 1, y: 1 } : point(node['@EndPoint']);
  if (startPoint === undefined) return { error: 'invalid @StartPoint' };
  if (endPoint === undefined) return { error: 'invalid @EndPoint' };

  const mappingMode =
    node['@MappingMode'] === undefined ? 'RelativeToBoundingBox' : node['@MappingMode'];
  if (mappingMode !== 'RelativeToBoundingBox' && mappingMode !== 'Absolute') {
    return { error: 'invalid @MappingMode' };
  }
  const spreadMethod = node['@SpreadMethod'] === undefined ? 'Pad' : node['@SpreadMethod'];
  if (spreadMethod !== 'Pad' && spreadMethod !== 'Reflect' && spreadMethod !== 'Repeat') {
    return { error: 'invalid @SpreadMethod' };
  }
  const result = gradientStops(node[STOPS_ELEMENT]);
  if ('error' in result) return result;
  return {
    brush: { kind, startPoint, endPoint, mappingMode, spreadMethod, opacity, stops: result.stops },
  };
}

export function drawableBrush(value: unknown): BrushResult {
  const parsed = parseBrush(value);
  if ('error' in parsed) return parsed;
  const { brush } = parsed;
  if (brush.kind !== 'SolidColorBrush' && brush.stops.length > 1 && brush.spreadMethod !== 'Pad')
    return { error: `unsupported spread method ${brush.spreadMethod}` };
  return parsed;
}
