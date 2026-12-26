// A ButtonItem's looks and image: docs/format/simhub-item-model.md, ButtonItem.
import { isLibraryImage, namedImage } from '../model/button-item';
import { ITEM_ID, type ButtonItem, type ButtonItemProps } from '../model/dashboard';
import { BUTTON_ITEM_DEFAULTS, effective } from '../model/defaults';
import type { Box, Size } from './geometry';
import type { LoadedImage } from './images';
import type { drawPlaceholder } from './placeholder';
import type { ImageDrawing, RenderContext } from './render-context';

export type ButtonLook = 'normal' | 'pressed' | 'disabled';

/**
 * What names a button to `ScreenAssets.pressed`: its path as drawn, and its identity, as the layer
 * screens drawn together number their items alike.
 */
export function pressedKey(button: ButtonItem, path: string): string {
  return `${path}#${String(button[ITEM_ID])}`;
}

export function buttonEnabled(props: ButtonItemProps): boolean {
  return effective(props, BUTTON_ITEM_DEFAULTS, 'IsEnabled');
}

export function buttonLook(
  button: ButtonItem,
  path: string,
  pressed: ReadonlySet<string> | undefined,
): ButtonLook {
  if (!buttonEnabled(button.props)) return 'disabled';
  return pressed?.has(pressedKey(button, path)) === true ? 'pressed' : 'normal';
}

/** Whether a click leaves the button pressed, until the next one. */
export function buttonToggles(props: ButtonItemProps): boolean {
  return effective(props, BUTTON_ITEM_DEFAULTS, 'ButtonStyle') === 1;
}

/** How much of the button's image and items shows in `look`, from 0 to 1. */
export function lookOpacity(props: ButtonItemProps, look: ButtonLook): number {
  if (look === 'normal') return 1;
  const key = look === 'pressed' ? 'PressedOpacity' : 'DisabledOpacity';
  return Math.min(1, Math.max(0, effective(props, BUTTON_ITEM_DEFAULTS, key) / 100));
}

/**
 * Draws the image of the look as large as fits in `box`, centred; the caller fades it by the look.
 */
export function drawButtonImage<Bitmap extends Size>(
  ctx: RenderContext & ImageDrawing<Bitmap>,
  base: Size,
  box: Box,
  props: ButtonItemProps,
  look: ButtonLook,
  images: ReadonlyMap<string, LoadedImage<Bitmap>>,
  mark: typeof drawPlaceholder,
  label: string,
  warnings: string[],
): void {
  const name =
    (look === 'pressed' ? namedImage(props.PressedImage) : undefined) ?? namedImage(props.Image);
  if (name === undefined) return;
  ctx.save();
  const image = images.get(name);
  if (isLibraryImage(name)) {
    warnings.push(
      `${label} shows "${name}", an image that comes with SimHub and is not in the dashboard, so only its box is marked.`,
    );
    mark(ctx, base, box, 'SimHub image');
  } else if (image === undefined) {
    warnings.push(
      `${label} shows image "${name}", which is not loaded (see the dashboard's warnings); a placeholder is drawn.`,
    );
    mark(ctx, base, box, 'ButtonItem');
  } else {
    // Unlike an ImageItem's, which is stretched.
    const { width, height } = image.size ?? image.bitmap;
    const scale = Math.min(box.width / width, box.height / height);
    ctx.drawImage(
      image.bitmap,
      box.left + (box.width - width * scale) / 2,
      box.top + (box.height - height * scale) / 2,
      width * scale,
      height * scale,
    );
  }
  ctx.restore();
}
