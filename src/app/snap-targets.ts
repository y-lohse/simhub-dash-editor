// What on the screen a drag can snap to.
import { containerOf, itemAtPath, SCREEN } from '../model/containers';
import type { Item } from '../model/dashboard';
import type { Box, Size } from '../model/geometry';
import { positionsSetByLayout } from '../model/group-layout';
import { transformedBounds, unionBox } from '../renderer/geometry';
import { itemsTouching, type ItemOutline } from '../renderer/item-outlines';
import type { Guide } from './guides';
import { targetsOf, type SnapTargets } from './snap';

/** The upright box around the outline, in dashboard pixels. */
function surrounding({ box, matrix }: ItemOutline): Box {
  return transformedBounds(box, matrix);
}

/**
 * The guides, and the lines of the screen and of every visible item, without those at `excluded`,
 * what they hold and their copies in repeated layers. A layer is not drawn itself: its items are the
 * targets.
 */
export function snapTargets(
  outlines: readonly ItemOutline[],
  screen: Size,
  excluded: readonly string[],
  guides: readonly Guide[],
): SnapTargets {
  const area = { left: 0, top: 0, ...screen };
  const visible = outlines.filter(
    (outline) =>
      !outline.layer &&
      !outline.hidden &&
      !excluded.some((path) => outline.path === path || outline.path.startsWith(`${path}.`)) &&
      // Not cut off altogether by the screen or a group.
      itemsTouching([outline], area).length > 0,
  );
  return targetsOf(screen, visible.map(surrounding), guides);
}

/** The upright box around the outlines of the items at `paths`, as they are selected. */
export function commonOutline(
  outlines: readonly ItemOutline[],
  paths: readonly string[],
): Box | null {
  return outlines
    .filter((outline) => !outline.copy && paths.includes(outline.path))
    .reduce<Box | null>((all, outline) => unionBox(all, surrounding(outline)), null);
}

/** The items a group moves along when those at `paths` are resized: the ones it lines up after. */
export function shiftedByResize(items: readonly Item[], paths: readonly string[]): string[] {
  return paths.flatMap((path) => {
    const container = containerOf(path);
    const holder = container === SCREEN ? undefined : itemAtPath(items, container);
    if (holder?.kind !== 'GroupItem') return [];
    const { left, top } = positionsSetByLayout(holder.props);
    if (!left && !top) return [];
    const index = Number(path.slice(container.length + 1));
    return (holder.props.Childrens ?? [])
      .map((_, i) => `${container}.${String(i)}`)
      .slice(index + 1);
  });
}
