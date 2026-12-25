import { strFromU8 } from 'fflate';

// What a picture file is, judged by its content, and the size SimHub writes for it:
// docs/format/package.md, "Images".

export type ImageExtension = '.png' | '.jpg' | '.svg';

export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

export interface ImageFile {
  readonly extension: ImageExtension;
  /** The descriptor's `Width` × `Height`, in units of 1/96 inch. */
  readonly size: ImageSize;
  /** Null for an SVG, which has none. */
  readonly pixels: ImageSize | null;
}

export type ReadImageFile =
  | { readonly ok: true; readonly image: ImageFile }
  /** `reason` finishes "“name” …". */
  | { readonly ok: false; readonly reason: string };

export function readImageFile(bytes: Uint8Array): ReadImageFile {
  if (bytes.length === 0) return { ok: false, reason: 'is empty' };
  if (startsWith(bytes, PNG_SIGNATURE)) return pngFile(bytes) ?? broken('PNG');
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return jpgFile(bytes) ?? broken('JPG');
  const svg = svgRoot(textOf(bytes));
  if (svg !== null) {
    const size = svgSize(svg.attributes);
    return {
      ok: true,
      image: {
        extension: '.svg',
        size: { width: whole(size.width), height: whole(size.height) },
        pixels: null,
      },
    };
  }
  return { ok: false, reason: 'is not a PNG, JPG or SVG image' };
}

function broken(type: string): ReadImageFile {
  return { ok: false, reason: `cannot be read: it is a damaged or incomplete ${type} file` };
}

/** Down to a whole unit; the margin keeps 96 × 96 / 96 from falling to 95. */
function whole(units: number): number {
  return Math.floor(units + 1e-9);
}

function raster(
  extension: '.png' | '.jpg',
  pixels: ImageSize,
  dpi: ImageSize,
): ReadImageFile | null {
  if (pixels.width === 0 || pixels.height === 0) return null;
  const size = {
    width: whole((pixels.width * 96) / dpi.width),
    height: whole((pixels.height * 96) / dpi.height),
  };
  return { ok: true, image: { extension, size, pixels } };
}

const NO_DPI: ImageSize = { width: 96, height: 96 };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function pngFile(bytes: Uint8Array): ReadImageFile | null {
  const view = viewOf(bytes);
  let pixels: ImageSize | null = null;
  let dpi = NO_DPI;
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = view.getUint32(at);
    const type = ascii(bytes, at + 4, 4);
    const data = at + 8;
    if (data + length + 4 > bytes.length) return null;
    if (type === 'IHDR' && length >= 8) {
      pixels = { width: view.getUint32(data), height: view.getUint32(data + 4) };
    } else if (type === 'pHYs' && length >= 9) {
      const [x, y, metres] = [view.getUint32(data), view.getUint32(data + 4), bytes[data + 8]];
      // Without the unit the two numbers only give the shape of a pixel.
      if (metres === 1 && x > 0 && y > 0) dpi = { width: x * 0.0254, height: y * 0.0254 };
    } else if (type === 'IEND') {
      return pixels === null ? null : raster('.png', pixels, dpi);
    }
    at = data + length + 4;
  }
  return null;
}

interface Exif {
  readonly dpi: ImageSize | null;
  /** Where the orientation's value is in the file, and whether it is little-endian. */
  readonly orientation: { at: number; little: boolean; value: number } | null;
}

/** The segments of a JPG up to its picture data. */
function* jpgSegments(bytes: Uint8Array): Generator<{ marker: number; at: number; end: number }> {
  const view = viewOf(bytes);
  for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xff;) {
    const marker = bytes[at + 1] ?? 0;
    // A marker may be padded with more 0xFF bytes.
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    const end = at + 2 + view.getUint16(at + 2);
    if (end > bytes.length) return;
    yield { marker, at: at + 4, end };
    if (marker === 0xda) return;
    at = end;
  }
}

function jpgFile(bytes: Uint8Array): ReadImageFile | null {
  const view = viewOf(bytes);
  let pixels: ImageSize | null = null;
  let jfif: ImageSize | null = null;
  let exif: ImageSize | null = null;
  let scanned = false;
  for (const { marker, at, end } of jpgSegments(bytes)) {
    if (marker === 0xe0 && end - at >= 12 && ascii(bytes, at, 5) === 'JFIF\0') {
      jfif = perInch(bytes[at + 7] ?? 0, view.getUint16(at + 8), view.getUint16(at + 10), 1);
    } else if (marker === 0xe1) {
      exif ??= readExif(bytes, at, end)?.dpi ?? null;
    } else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (end - at >= 5) pixels = { width: view.getUint16(at + 3), height: view.getUint16(at + 1) };
    } else if (marker === 0xda) {
      scanned = true;
    }
  }
  if (pixels === null || !scanned || !hasEndMarker(bytes)) return null;
  return raster('.jpg', pixels, jfif ?? exif ?? NO_DPI);
}

function hasEndMarker(bytes: Uint8Array): boolean {
  for (let at = bytes.length - 2; at > 1; at--) {
    if (bytes[at] === 0xff && bytes[at + 1] === 0xd9) return true;
  }
  return false;
}

/** `unit` is 1 for inches and `inch + 1` for centimetres; anything else gives no resolution. */
function perInch(unit: number, x: number, y: number, inch: number): ImageSize | null {
  const factor = unit === inch ? 1 : unit === inch + 1 ? 2.54 : 0;
  return factor > 0 && x > 0 && y > 0 ? { width: x * factor, height: y * factor } : null;
}

function readExif(bytes: Uint8Array, at: number, end: number): Exif | null {
  if (end - at < 14 || ascii(bytes, at, 6) !== 'Exif\0\0') return null;
  const tiff = at + 6;
  const little = ascii(bytes, tiff, 2) === 'II';
  const view = viewOf(bytes);
  const short = (offset: number) => view.getUint16(offset, little);
  const long = (offset: number) => view.getUint32(offset, little);
  const directory = tiff + long(tiff + 4);
  if (directory + 2 > end) return null;
  let x = 0;
  let y = 0;
  // Inches, when the tag is left out.
  let unit = 2;
  let orientation: Exif['orientation'] = null;
  for (let i = 0; i < short(directory); i++) {
    const entry = directory + 2 + 12 * i;
    if (entry + 12 > end) break;
    const tag = short(entry);
    const rational = () => {
      const value = tiff + long(entry + 8);
      if (value + 8 > end) return 0;
      const divisor = long(value + 4);
      return divisor === 0 ? 0 : long(value) / divisor;
    };
    if (tag === 0x0112) orientation = { at: entry + 8, little, value: short(entry + 8) };
    else if (tag === 0x011a) x = rational();
    else if (tag === 0x011b) y = rational();
    else if (tag === 0x0128) unit = short(entry + 8);
  }
  return { dpi: perInch(unit, x, y, 2), orientation };
}

/**
 * The bytes to hand a browser, which would turn a JPG as its EXIF orientation says; SimHub is
 * assumed not to. The given bytes when there is nothing to turn.
 */
export function withoutOrientation(bytes: Uint8Array): Uint8Array {
  if (!startsWith(bytes, [0xff, 0xd8, 0xff])) return bytes;
  for (const { marker, at, end } of jpgSegments(bytes)) {
    if (marker !== 0xe1) continue;
    const orientation = readExif(bytes, at, end)?.orientation;
    if (orientation === undefined || orientation === null || orientation.value === 1) continue;
    const copy = new Uint8Array(bytes);
    viewOf(copy).setUint16(orientation.at, 1, orientation.little);
    return copy;
  }
  return bytes;
}

/**
 * An SVG with its root sized in px and given a `viewBox`, so that a browser stretches it to any box
 * as it does a bitmap. Null when the bytes are not an SVG.
 */
export function svgForDrawing(bytes: Uint8Array): string | null {
  // Every picture of a dashboard comes here: a bitmap is not read as text.
  if (startsWith(bytes, PNG_SIGNATURE) || startsWith(bytes, [0xff, 0xd8])) return null;
  const text = textOf(bytes);
  const root = svgRoot(text);
  if (root === null) return null;
  const { attributes } = root;
  const { width, height } = svgSize(attributes);
  const kept = [...attributes]
    .filter(([name]) => name !== 'width' && name !== 'height' && name !== 'viewBox')
    .map(([name, value]) => `${name}=${value.quote}${value.text}${value.quote}`);
  const viewBox = attributes.get('viewBox')?.text ?? `0 0 ${String(width)} ${String(height)}`;
  const tag = [
    `<${root.name}`,
    ...kept,
    `width="${String(width)}"`,
    `height="${String(height)}"`,
    `viewBox="${viewBox}"`,
  ].join(' ');
  // The declaration may name the encoding the text was read from.
  const prolog = text.slice(0, root.start).replace(/^\s*<\?xml\s[\s\S]*?\?>/, '');
  return prolog + tag + text.slice(root.end);
}

interface SvgRoot {
  readonly name: string;
  readonly attributes: ReadonlyMap<string, { text: string; quote: string }>;
  /** From the `<` of the root's tag to just before its `>` or `/>`. */
  readonly start: number;
  readonly end: number;
}

// What may stand before the root element.
const PROLOG = /\s+|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE(?:[^[>]|\[[\s\S]*?\])*>/y;

function svgRoot(text: string): SvgRoot | null {
  let start = 0;
  for (PROLOG.lastIndex = 0; PROLOG.test(text);) start = PROLOG.lastIndex;
  const opening = /<((?:[\w.-]+:)?svg)(?=[\s/>])/y;
  opening.lastIndex = start;
  const name = opening.exec(text)?.[1];
  if (name === undefined) return null;
  const attribute = /\s+([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
  attribute.lastIndex = opening.lastIndex;
  const attributes = new Map<string, { text: string; quote: string }>();
  let end = opening.lastIndex;
  for (let match = attribute.exec(text); match !== null; match = attribute.exec(text)) {
    const [, key = '', double, single] = match;
    attributes.set(key, { text: double ?? single ?? '', quote: double === undefined ? "'" : '"' });
    end = attribute.lastIndex;
  }
  return /^\s*\/?>/.test(text.slice(end, end + 1000)) ? { name, attributes, start, end } : null;
}

// CSS px per unit, 96 to the inch.
const UNITS: Record<string, number> = {
  '': 1,
  px: 1,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  q: 96 / 101.6,
  pt: 96 / 72,
  pc: 16,
};

/** The size CSS gives an SVG: its own `width` and `height`, else its `viewBox`, else 300 × 150. */
function svgSize(attributes: SvgRoot['attributes']): ImageSize {
  const length = (name: string) => {
    const match = /^\s*(\d*\.?\d+(?:e[+-]?\d+)?)\s*([a-z]*)\s*$/i.exec(
      attributes.get(name)?.text ?? '',
    );
    const value = Number(match?.[1]) * (UNITS[match?.[2]?.toLowerCase() ?? ''] ?? NaN);
    return value > 0 && Number.isFinite(value) ? value : null;
  };
  const [, , boxWidth = 0, boxHeight = 0] = (attributes.get('viewBox')?.text ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const box = boxWidth > 0 && boxHeight > 0 ? { width: boxWidth, height: boxHeight } : null;
  const width = length('width');
  const height = length('height');
  if (width !== null && height !== null) return { width, height };
  if (box === null) return { width: width ?? 300, height: height ?? 150 };
  if (width !== null) return { width, height: (width * box.height) / box.width };
  if (height !== null) return { width: (height * box.width) / box.height, height };
  return box;
}

/** UTF-16 when it starts with that byte order mark, else UTF-8. */
function textOf(bytes: Uint8Array): string {
  const little = startsWith(bytes, [0xff, 0xfe]);
  if (!little && !startsWith(bytes, [0xfe, 0xff])) return strFromU8(bytes);
  const view = viewOf(bytes);
  let text = '';
  for (let at = 0; at + 2 <= bytes.length; at += 2) {
    text += String.fromCharCode(view.getUint16(at, little));
  }
  return text;
}

function startsWith(bytes: Uint8Array, start: readonly number[]): boolean {
  return start.every((byte, i) => bytes[i] === byte);
}

function ascii(bytes: Uint8Array, at: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + length));
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
