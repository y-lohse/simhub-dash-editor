// What becomes of what names an image or a font that is deleted.
import type { NameRef } from '../model/names-in-files';

export const IMAGE_GONE = 'The settings that show it will have no image.';
export const FONT_GONE =
  'Texts keep its name, and are drawn in another font until the dashboard or the PC has it.';

export function afterDeleting(uses: readonly NameRef[], gone: string): string {
  return uses.some((use) => use.formula)
    ? `${gone} Formulas that write its name stay as they are.`
    : gone;
}
