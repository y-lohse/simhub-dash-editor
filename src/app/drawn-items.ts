// Where the renderer draws the items a resize changes, as the model takes it.
import type { Item } from '../model/dashboard';
import type { Size } from '../model/geometry';
import type { DrawnItem, ResizePlan } from '../model/resize-items';
import { multiply, rotationAboutCentre, type Matrix } from '../renderer/geometry';
import { shownImage } from '../renderer/image-item';
import type { ItemOutline } from '../renderer/item-outlines';
import type { ScreenAssets } from '../renderer/render-screen';
import type { Guide } from './guides';
import { containerMatrix } from './move-direction';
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

const degrees = ({ a, b }: Matrix) => (Math.atan2(b, a) * 180) / Math.PI;

export function drawnItem(
  { items, outlines, images }: Drawing,
  path: string,
): DrawnItem | undefined {
  const outline = outlineAt(outlines, path);
  const item = itemAtPath(items, path);
  if (outline === undefined || item === undefined) return undefined;
  return {
    box: outline.box,
    rotation: degrees(outline.matrix) - degrees(containerMatrix(outlines, items, path)),
    imageKnown:
      (item.kind !== 'ImageItem' && item.kind !== 'ButtonItem') ||
      shownImage(item.props, images) !== undefined,
  };
}

/** From the coordinates of the plan's frame, before its turn, to dashboard pixels. */
export function frameMatrix({ outlines }: Drawing, { targets, frame }: ResizePlan): Matrix {
  const [first] = targets;
  const outline = first && outlineAt(outlines, first.path);
  if (first === undefined || outline === undefined) throw new Error('A target is not drawn');
  const container = multiply(outline.matrix, rotationAboutCentre(outline.box, -first.rotation));
  return multiply(container, rotationAboutCentre(frame.box, frame.rotation));
}
