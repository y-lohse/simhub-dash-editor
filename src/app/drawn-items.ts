// Where the renderer draws the items a resize changes, as the model takes it.
import type { Item } from '../model/dashboard';
import type { Size } from '../model/geometry';
import type { DrawnItem, ResizePlan } from '../model/resize-items';
import { multiply, turnAboutCentre, type Matrix } from '../renderer/geometry';
import { shownImage } from '../renderer/image-item';
import type { ItemOutline } from '../renderer/item-outlines';
import { itemTurn } from '../renderer/item-placement';
import { sharedProperties } from '../renderer/item-properties';
import { contentsMatrix } from '../renderer/kept-places';
import type { ScreenAssets } from '../renderer/render-screen';
import type { Guide } from './guides';
import { containerOf } from './item-selection';
import { itemAtPath } from './problem-item';

/** What is on the canvas: the drawn screen's items, their outlines and its images. */
export interface Drawing {
  readonly items: readonly Item[];
  readonly outlines: readonly ItemOutline[];
  readonly images: ScreenAssets<unknown>['images'];
  /** The dashboard's size; null when it has none. */
  readonly base: Size | null;
  /** The guides shown on it. */
  readonly guides: readonly Guide[];
}

const outlineAt = (outlines: readonly ItemOutline[], path: string) =>
  outlines.find((outline) => !outline.copy && !outline.layer && outline.path === path);

export function drawnItem(
  { items, outlines, images }: Drawing,
  path: string,
): DrawnItem | undefined {
  const outline = outlineAt(outlines, path);
  const item = itemAtPath(items, path);
  if (outline === undefined || item === undefined) return undefined;
  return {
    box: outline.box,
    turn: itemTurn(sharedProperties(item)),
    imageKnown:
      (item.kind !== 'ImageItem' && item.kind !== 'ButtonItem') ||
      shownImage(item.props, images) !== undefined,
  };
}

/** From the coordinates of the plan's frame, before its turn, to dashboard pixels. */
export function frameMatrix(
  { items, outlines }: Drawing,
  { targets: [first], frame }: ResizePlan,
): Matrix {
  const container = first && contentsMatrix(outlines, items, containerOf(first.path));
  if (container == null) throw new Error('A target is not drawn');
  return multiply(container, turnAboutCentre(frame.box, frame.turn));
}
