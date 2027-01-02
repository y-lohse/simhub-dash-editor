// Reading the picture files the user picked or dropped: what is taken, refused and warned about.
import type { NewImage } from '../model/edit-images';
import { readPicture } from '../model/read-picture';
import { decodeImageBitmap } from '../renderer/images';

export { LARGE_PIXELS, LARGE_BYTES } from '../model/read-picture';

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
    const read = readPicture(file.name, bytes);
    if ('error' in read) {
      messages.push(read.error);
      continue;
    }
    try {
      (await decodeImageBitmap(bytes)).close();
    } catch {
      const needs =
        read.picture.image.extension === '.svg' ? ' An SVG needs an xmlns attribute.' : '';
      messages.push(`“${file.name}” cannot be read: the browser cannot draw it.${needs}`);
      continue;
    }
    if (read.warning) messages.push(read.warning);
    images.push(read.picture);
  }
  return { images, messages };
}
