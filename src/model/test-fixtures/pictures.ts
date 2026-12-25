// Picture files made byte by byte, for the tests of reading and describing them.
import { strToU8, zlibSync } from 'fflate';

const bytes = (...parts: (ArrayLike<number> | number[])[]) =>
  new Uint8Array(parts.flatMap((part) => Array.from(part)));

const u32 = (value: number) => [
  value >>> 24,
  (value >>> 16) & 255,
  (value >>> 8) & 255,
  value & 255,
];
const u16 = (value: number) => [value >>> 8, value & 255];

function crc32(data: Uint8Array): number {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function chunk(type: string, data: ArrayLike<number>): Uint8Array {
  const body = bytes(strToU8(type), data);
  return bytes(u32(data.length), body, u32(crc32(body)));
}

/** An opaque PNG of one colour; `perMetre` writes a `pHYs` chunk. */
export function png(
  width: number,
  height: number,
  options: { perMetre?: number; rgb?: readonly [number, number, number] } = {},
): Uint8Array {
  const { perMetre, rgb = [255, 0, 0] } = options;
  const row = [0, ...Array.from({ length: width }, () => rgb).flat()];
  const pixels = new Uint8Array(Array.from({ length: height }, () => row).flat());
  return bytes(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    chunk('IHDR', [...u32(width), ...u32(height), 8, 2, 0, 0, 0]),
    perMetre === undefined ? [] : chunk('pHYs', [...u32(perMetre), ...u32(perMetre), 1]),
    chunk('IDAT', zlibSync(pixels)),
    chunk('IEND', []),
  );
}

const segment = (marker: number, data: ArrayLike<number>) =>
  bytes([0xff, marker], u16(data.length + 2), data);

/**
 * The headers of a JPG, which is all that is read of one here; the picture data is not real.
 * `jfif` is its unit and densities, `exif` its resolution in dots per inch and orientation.
 */
export function jpgHeaders(
  width: number,
  height: number,
  options: {
    jfif?: readonly [unit: number, x: number, y: number];
    exif?: { dpi?: number; orientation?: number };
  } = {},
): Uint8Array {
  const { jfif, exif } = options;
  return bytes(
    [0xff, 0xd8],
    jfif === undefined
      ? []
      : segment(0xe0, [
          ...strToU8('JFIF\0'),
          1,
          2,
          jfif[0],
          ...u16(jfif[1]),
          ...u16(jfif[2]),
          0,
          0,
        ]),
    exif === undefined ? [] : segment(0xe1, exifData(exif)),
    segment(0xc0, [8, ...u16(height), ...u16(width), 1, 1, 0x11, 0]),
    segment(0xda, [1, 1, 0, 0, 63, 0]),
    [0, 0xff, 0xd9],
  );
}

// A big-endian TIFF with one directory, and the two rationals after it.
function exifData({ dpi, orientation }: { dpi?: number; orientation?: number }): number[] {
  const count = (orientation === undefined ? 0 : 1) + (dpi === undefined ? 0 : 3);
  const after = 8 + 2 + 12 * count + 4;
  const short = (tag: number, value: number) => [
    ...u16(tag),
    ...u16(3),
    ...u32(1),
    ...u16(value),
    0,
    0,
  ];
  const rational = (tag: number, at: number) => [...u16(tag), ...u16(5), ...u32(1), ...u32(at)];
  return [
    ...strToU8('Exif\0\0'),
    ...strToU8('MM'),
    ...u16(42),
    ...u32(8),
    ...u16(count),
    ...(orientation === undefined ? [] : short(0x0112, orientation)),
    ...(dpi === undefined
      ? []
      : [...rational(0x011a, after), ...rational(0x011b, after + 8), ...short(0x0128, 2)]),
    ...u32(0),
    ...(dpi === undefined ? [] : [...u32(dpi), ...u32(1), ...u32(dpi), ...u32(1)]),
  ];
}

export const svg = (text: string): Uint8Array => strToU8(text);
