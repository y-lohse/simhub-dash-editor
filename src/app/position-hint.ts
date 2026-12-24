import type { Item } from '../model/dashboard';
import { planMove, type BlockedItem, type MoveBlock } from '../model/move-items';
import { itemName, itemType } from './item-summary';

export interface PositionMarker {
  /** ⊘ for a lock, ƒ for a formula, ▣ for a group, ! for a position the file does not give. */
  readonly glyph: string;
  /** Why moving is limited, one sentence per reason. */
  readonly hint: readonly string[];
}

const GLYPHS: readonly (readonly [MoveBlock['cause'], string])[] = [
  ['lock', '⊘'],
  ['formula', 'ƒ'],
  ['group', '▣'],
  ['position', '!'],
];

/**
 * What the outline of the item at `path` says about its position, null for nothing. A formula is
 * marked in static mode too, where it does not hold the item.
 */
export function positionMarker(
  items: readonly Item[],
  path: string,
  live: boolean,
): PositionMarker | null {
  const { blocked } = planMove(items, [path], true);
  if (blocked.length === 0) return null;
  return {
    glyph: GLYPHS.filter(([cause]) => blocked.some(({ block }) => block.cause === cause))
      .map(([, glyph]) => glyph)
      .join(''),
    hint: blocked.map((entry) => sentence(entry, path, live)),
  };
}

function sentence({ item, block, path: at }: BlockedItem, path: string, live: boolean): string {
  const subject = at === path ? '' : `In it, ${named(item)}: `;
  const keys = block.keys.join(' and ');
  switch (block.cause) {
    case 'lock':
      return `${subject}It is locked, by its own padlock or a container's, so it cannot be moved.`;
    case 'formula':
      return live
        ? `${subject}A formula sets ${keys}, so moving cannot change ${block.keys.length > 1 ? 'them' : 'it'}.`
        : `${subject}A formula sets ${keys}. Moving changes the written value, not the formula.`;
    case 'group':
      return `${subject}${named(block.group)} lines this item up, so moving cannot change its ${keys}.`;
    case 'position':
      return `${subject}The file gives no Left and Top numbers, so it cannot be moved.`;
  }
}

function named(item: Item): string {
  const name = itemName(item);
  return name === undefined || name === ''
    ? `an unnamed ${itemType(item)}`
    : `${itemType(item)} "${name}"`;
}
