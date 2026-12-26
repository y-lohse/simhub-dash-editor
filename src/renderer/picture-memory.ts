// Blurred items that have not changed are not blurred again: docs/decisions/0037-blur-and-skew.md.
import type { Item } from '../model/dashboard';

interface Picture<Bitmap> {
  /** All the picture depends on besides its item. */
  readonly key: readonly unknown[];
  /** Null after a first drawing: an item that changes all the time gets no picture. */
  readonly bitmap: Bitmap | null;
  /** What drawing it warned about. */
  readonly warnings: readonly string[];
}

type Pictures<Bitmap> = Map<Item, Picture<Bitmap>[]>;

/** The pictures of the previous drawing of a screen and of the present one; older ones are gone. */
export interface PictureMemory<Bitmap> {
  previous: Pictures<Bitmap>;
  present: Pictures<Bitmap>;
}

export function newPictureMemory<Bitmap>(): PictureMemory<Bitmap> {
  return { previous: new Map(), present: new Map() };
}

export function startDrawing(memory: PictureMemory<unknown>): void {
  memory.previous = memory.present;
  memory.present = new Map();
}

/**
 * The picture of `item`, which `draw` makes when the previous drawing had the same `key`; null when
 * it had not. An item can be drawn several times, in the copies of a layer.
 */
export function keptPicture<Bitmap>(
  memory: PictureMemory<Bitmap>,
  item: Item,
  key: readonly unknown[],
  warnings: string[],
  draw: () => Bitmap,
): Bitmap | null {
  const before = memory.previous
    .get(item)
    ?.find((picture) => picture.key.every((value, i) => Object.is(value, key[i])));
  let picture: Picture<Bitmap> = before ?? { key, bitmap: null, warnings: [] };
  if (picture.bitmap !== null) {
    warnings.push(...picture.warnings);
  } else if (before !== undefined) {
    const from = warnings.length;
    const bitmap = draw();
    picture = { key, bitmap, warnings: warnings.slice(from) };
  }
  memory.present.set(item, [...(memory.present.get(item) ?? []), picture]);
  return picture.bitmap;
}
