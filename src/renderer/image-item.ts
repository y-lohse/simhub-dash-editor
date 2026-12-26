import type { ImageItemProps } from '../model/dashboard';
import { effective, IMAGE_ITEM_DEFAULTS } from '../model/defaults';
import { IMAGE_ITEM_KEYS } from '../model/parse-djson';
import type { Box, Size } from './geometry';
import type { LoadedImage } from './images';
import type { drawPlaceholder } from './placeholder';
import type { ImageDrawing, RenderContext } from './render-context';

/**
 * Undeclared keys that get no warning (docs/format/simhub-item-model.md, "Undeclared ImageItem
 * keys").
 */
const UNREPORTED_KEYS: ReadonlySet<string> = new Set([
  'Sid',
  'Id',
  'OriginalName',
  'Behavior',
  'IsEffectiveDelayConstrainer',
  // Blur and skew (#179).
  'BlurRadius',
  'SkewAngleX',
  'SkewAngleY',
]);

/** The loaded image an ImageItem shows; undefined when it names none or it is not loaded. */
export function shownImage<Bitmap>(
  props: Pick<ImageItemProps, 'Image'>,
  images: ReadonlyMap<string, LoadedImage<Bitmap>>,
): LoadedImage<Bitmap> | undefined {
  return props.Image === undefined ? undefined : images.get(props.Image);
}

/**
 * The box SimHub draws an ImageItem or a button in: its written box, or with `AutoSize` the image's size times
 * `AutoSizeScale` at its `Left`/`Top`. The written box is kept when there is no image to size it by.
 */
export function imageItemBox(
  props: Pick<ImageItemProps, 'AutoSize' | 'AutoSizeScale' | 'Image'>,
  written: Box,
  image: LoadedImage<Size> | undefined,
  label: string,
  warnings: string[],
): Box {
  if (props.AutoSize !== true || image === undefined) return written;
  let size = image.size;
  if (size === null) {
    warnings.push(
      `${label} has AutoSize, but Images gives no Width and Height for "${props.Image ?? ''}"; it is sized by the image's pixels.`,
    );
    size = { width: image.bitmap.width, height: image.bitmap.height };
  }
  const scale = effective(props, IMAGE_ITEM_DEFAULTS, 'AutoSizeScale');
  return {
    left: written.left,
    top: written.top,
    width: size.width * scale,
    height: size.height * scale,
  };
}

/** Draws the image stretched to `box` (from `imageItemBox`), or `mark` when it is not loaded. */
export function drawImageContent<Bitmap>(
  ctx: RenderContext & ImageDrawing<Bitmap>,
  base: Size,
  box: Box,
  props: ImageItemProps,
  image: LoadedImage<Bitmap> | undefined,
  mark: typeof drawPlaceholder,
  label: string,
  warnings: string[],
): void {
  const unknown = Object.keys(props).filter(
    (key) => !IMAGE_ITEM_KEYS.has(key) && !UNREPORTED_KEYS.has(key),
  );
  if (unknown.length > 0) {
    warnings.push(
      `${label} has keys the editor does not know (${unknown.join(', ')}); any effect they have is not drawn.`,
    );
  }
  if (props.AutoSize === undefined) {
    warnings.push(`${label} has no AutoSize; its image is stretched to its box.`);
  }
  const name = props.Image;
  if (name === undefined || name === '') {
    warnings.push(`${label} has no Image; only its background and border are drawn.`);
    return;
  }
  if (image === undefined) {
    warnings.push(
      `${label} shows image "${name}", which is not loaded (see the dashboard's warnings); a placeholder is drawn.`,
    );
    mark(ctx, base, box, 'ImageItem');
    return;
  }
  ctx.drawImage(image.bitmap, box.left, box.top, box.width, box.height);
}
