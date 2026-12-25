// Reading the picture files the user picked or dropped: what is taken, refused and warned about.
import type { NewImage } from '../model/edit-images';
import { readImageFile } from '../model/image-file';
import { decodeImageBitmap } from '../renderer/images';

/** Above either, a picture is taken with a warning. */
export const LARGE_PIXELS = 4096;
export const LARGE_BYTES = 5 * 1024 * 1024;

export interface ReadPictures {
  readonly images: NewImage[];
  /** Why files were refused, and which of those taken are very large. */
  readonly messages: string[];
}

export async function readPictures(files: readonly File[]): Promise<ReadPictures> {
  const images: NewImage[] = [];
  const messages: string[] = [];
  for (const file of files) {
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch (error) {
      messages.push(`“${file.name}” cannot be read: ${String(error)}`);
      continue;
    }
    const read = readImageFile(bytes);
    if (!read.ok) {
      messages.push(`“${file.name}” ${read.reason}.`);
      continue;
    }
    try {
      (await decodeImageBitmap(bytes)).close();
    } catch {
      const needs = read.image.extension === '.svg' ? ' An SVG needs an xmlns attribute.' : '';
      messages.push(`“${file.name}” cannot be read: the browser cannot draw it.${needs}`);
      continue;
    }
    const { pixels } = read.image;
    if (
      bytes.length > LARGE_BYTES ||
      (pixels !== null && Math.max(pixels.width, pixels.height) > LARGE_PIXELS)
    ) {
      messages.push(
        `“${file.name}” is very large (more than ${String(LARGE_PIXELS)} pixels on a side, or more than 5 MB): SimHub may be slow to draw it.`,
      );
    }
    images.push({ name: file.name, bytes, image: read.image });
  }
  return { images, messages };
}
