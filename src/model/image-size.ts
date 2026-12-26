import type { ButtonItem, ImageDescriptor, ImageItem, Item } from './dashboard';
import { effective, IMAGE_ITEM_DEFAULTS } from './defaults';
import { withoutSetting, withSetting } from './item-settings';

/** Whether SimHub sizes the item by its `Image`. */
export function isSizedByImage(item: Item): item is ImageItem | ButtonItem {
  return (item.kind === 'ImageItem' || item.kind === 'ButtonItem') && item.props.AutoSize === true;
}

/** SimHub leaves `AutoSizeScale` out at 1 (docs/format/simhub-item-model.md, "Drawing"). */
export function withoutDefaultScale<I extends Item>(item: I): I {
  if (item.kind !== 'ImageItem' && item.kind !== 'ButtonItem') return item;
  return effective(item.props, IMAGE_ITEM_DEFAULTS, 'AutoSizeScale') === 1
    ? withoutSetting(item, 'AutoSizeScale')
    : item;
}

/**
 * An `AutoSize` ImageItem or button with the box SimHub writes for it: its image's described size times
 * `AutoSizeScale`. Any other item, and the box of an image without a size, stay as they are.
 */
export function withImageSize<I extends Item>(item: I, images: readonly ImageDescriptor[]): I {
  if (!isSizedByImage(item)) return item;
  const scale = effective(item.props, IMAGE_ITEM_DEFAULTS, 'AutoSizeScale');
  const scaled = withoutDefaultScale(item);
  const name = item.props.Image;
  const image = images.find((candidate) => candidate.Name === name);
  if (name === undefined || image?.Width === undefined || image.Height === undefined) return scaled;
  return withSetting(
    withSetting(scaled, 'Width', image.Width * scale),
    'Height',
    image.Height * scale,
  );
}
