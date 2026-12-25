import type { Item } from '../model/dashboard';
import { planMove, writtenItems, type BlockedItem, type MoveBlock } from '../model/move-items';
import { whyNotResizable, type SizeBlock } from '../model/resize-items';
import { whyNotRotatable } from '../model/rotate-items';
import { itemName, itemType } from './item-summary';

export interface PositionMarker {
  /**
   * ⊘ for a lock, ƒ for a formula, ▣ for a group, ▢ for a widget that sizes itself, ! for a position
   * or size the file does not give.
   */
  readonly glyph: string;
  /** Why moving, resizing or turning is limited, one sentence per reason. */
  readonly hint: readonly string[];
}

const GLYPHS: readonly (readonly [MoveBlock['cause'] | SizeBlock['cause'], string])[] = [
  ['lock', '⊘'],
  ['formula', 'ƒ'],
  ['group', '▣'],
  ['widget', '▢'],
  ['position', '!'],
  ['size', '!'],
];

/**
 * What the outline of the item at `path` says about its position, size and angle, null for nothing.
 * A formula is marked in static mode too, where it does not hold the item.
 */
export function positionMarker(
  items: readonly Item[],
  path: string,
  live: boolean,
): PositionMarker | null {
  const { blocked } = planMove(items, [path], true);
  // A lock is said once, and so is a position the file does not give.
  const sized = writtenItems(items, [path]).flatMap(({ item, path: at }) =>
    whyNotResizable(items, at, true)
      .filter(({ cause }) => cause !== 'position')
      .map((block) => ({ item, block, path: at })),
  );
  const locked = blocked.some(({ block }) => block.cause === 'lock');
  const reasons = [...blocked, ...(locked ? [] : sized)];
  // A lock is said by moving, and what cannot be turned at all has no angle to miss.
  const turning = whyNotRotatable(items, path, true) === 'formula';
  if (reasons.length === 0 && !turning) return null;
  return {
    glyph: GLYPHS.filter(
      ([cause]) =>
        reasons.some(({ block }) => block.cause === cause) || (turning && cause === 'formula'),
    )
      .map(([, glyph]) => glyph)
      .join(''),
    hint: [
      ...blocked.map((entry) => blockedSentence(entry, path, live)),
      ...(locked ? [] : sized.map((entry) => sizeSentence(entry, path, live))),
      ...(turning ? [rotationSentence(live)] : []),
    ],
  };
}

function rotationSentence(live: boolean): string {
  return live
    ? 'A formula sets Rotation, so turning cannot change it.'
    : 'A formula sets Rotation. Turning changes the written value, not the formula.';
}

function sizeSentence(
  { item, block, path: at }: { item: Item; block: SizeBlock; path: string },
  path: string,
  live: boolean,
): string {
  const subject = at === path ? '' : `In it, ${named(item)}: `;
  switch (block.cause) {
    case 'formula': {
      const keys = block.keys.join(' and ');
      return live
        ? `${subject}A formula sets ${keys}, so resizing cannot change ${block.keys.length > 1 ? 'them' : 'it'}.`
        : `${subject}A formula sets ${keys}. Resizing changes the written value, not the formula.`;
    }
    case 'group': {
      const keys = block.keys.join(' and ');
      return block.how === 'stretches'
        ? `${subject}The group ${named(block.group)} stretches this item, so resizing cannot change its ${keys}.`
        : `${subject}The group ${named(block.group)} places this item by its size, so no side would stay in place: resizing cannot change its ${keys}.`;
    }
    case 'widget':
      return `${subject}The widget sizes itself, so it cannot be resized.`;
    case 'position':
      return `${subject}The file gives no Left and Top numbers, so it cannot be resized.`;
    case 'size':
      return `${subject}The file gives no number for ${block.keys.join(' and ')}, so resizing cannot change ${block.keys.length > 1 ? 'them' : 'it'}.`;
  }
}

/** Why `block` limits moving, said of the item at `path`: one in it is named. */
export function blockedSentence(
  { item, block, path: at }: BlockedItem,
  path: string,
  live: boolean,
): string {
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
      return `${subject}The group ${named(block.group)} lines this item up, so moving cannot change its ${keys}.`;
    case 'position':
      return `${subject}The file gives no Left and Top numbers, so it cannot be moved.`;
  }
}

/** How a sentence names an item. */
export function named(item: Item): string {
  const name = itemName(item);
  return name === undefined || name === '' ? `(unnamed ${itemType(item)})` : `“${name}”`;
}
