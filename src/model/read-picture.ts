import type { NewImage } from './edit-images';
import { readImageFile } from './image-file';

/** Above either, a picture is taken with a warning. */
export const LARGE_PIXELS = 4096;
export const LARGE_BYTES = 5 * 1024 * 1024;

export function readPicture(
  name: string,
  bytes: Uint8Array,
): { picture: NewImage; warning: string | null } | { error: string } {
  const read = readImageFile(bytes);
  if (!read.ok) return { error: `“${name}” ${read.reason}.` };
  const { pixels } = read.image;
  const large =
    bytes.length > LARGE_BYTES ||
    (pixels !== null && Math.max(pixels.width, pixels.height) > LARGE_PIXELS);
  return {
    picture: { name, bytes, image: read.image },
    warning: large
      ? `“${name}” is very large (more than ${String(LARGE_PIXELS)} pixels on a side, or more than 5 MB): SimHub may be slow to draw it.`
      : null,
  };
}
