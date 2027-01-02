import type { Screen } from '../../src/model/dashboard';
import { findShownItem, screenIndices } from '../../src/model/show-dashboard';
import {
  backingSize,
  inflated,
  transformedBounds,
  unionBox,
  type Box,
  type Size,
} from '../../src/renderer/geometry';
import type { Matrix } from '../../src/model/geometry';
import type { RenderRequest } from './protocol';

/** Null is the live dashboard's automatic choice. */
export function renderScreens(screens: Screen[], request: RenderRequest): number[] | null | string {
  const { screen: wanted, live, widget, item } = request;
  if (live !== null && widget !== null)
    return 'A live frame is of the main dashboard, not a widget.';
  if (live !== null && wanted === null) return null;
  const selected = screenIndices(screens, wanted);
  if (typeof selected === 'string') return selected;
  if (selected.length !== 1 && (live !== null || item !== undefined)) {
    return 'Choose one screen with --screen and its 0-based index.';
  }
  return selected;
}

export function itemCrop(
  base: Size,
  screen: Screen,
  outlines: readonly { path: string; box: Box; matrix: Matrix }[],
  selector: string,
): Box | string {
  const found = findShownItem(screen, selector);
  if ('error' in found) return found.error;
  const { path } = found;
  let bounds: Box | null = null;
  for (const outline of outlines) {
    if (outline.path === path)
      bounds = unionBox(bounds, transformedBounds(outline.box, outline.matrix));
  }
  if (bounds === null) return `Item ${path} has no box to crop.`;
  const size = backingSize(base, 1);
  const box = inflated(bounds, 32);
  const left = Math.max(0, Math.floor(box.left));
  const top = Math.max(0, Math.floor(box.top));
  const right = Math.min(size.width, Math.ceil(box.left + box.width));
  const bottom = Math.min(size.height, Math.ceil(box.top + box.height));
  if (!(right > left && bottom > top)) return `Item ${path} is outside the screen.`;
  return { left, top, width: right - left, height: bottom - top };
}
