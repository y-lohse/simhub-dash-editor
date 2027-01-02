import { childItems, childPath, isGroup, itemAtPath } from '../model/containers';
import type { Item } from '../model/dashboard';
import { whyNotMovable, writtenItems, type MoveBlock } from '../model/move-items';
import { whyNotResizable, type SizeBlock } from '../model/resize-items';
import { whyNotRotatable } from '../model/rotate-items';
import { itemName, itemType } from './item-summary';

export interface PositionMarker {
  readonly glyph: string;
  readonly hint: readonly string[];
}

type Block = MoveBlock | SizeBlock | { cause: 'formula'; keys: ['Rotation'] };
type Place = 'group' | 'layer' | null;

const GLYPHS: readonly (readonly [Block['cause'], string])[] = [
  ['lock', '⊘'],
  ['formula', 'ƒ'],
  ['group', '▣'],
  ['widget', '▢'],
  ['position', '!'],
  ['size', '!'],
];

/** Formulas are marked even in static mode, where they do not hold the item. */
function limits(items: readonly Item[], path: string): Block[] {
  const move = whyNotMovable(items, path, true);
  if (move.some(({ cause }) => cause === 'lock')) return move;
  const size = whyNotResizable(items, path, true).filter(({ cause }) => cause !== 'position');
  const blocks: Block[] = [...move, ...size];
  if (whyNotRotatable(items, path, true) === 'formula') {
    blocks.push({ cause: 'formula', keys: ['Rotation'] });
  }
  return blocks;
}

export function positionMarker(
  items: readonly Item[],
  path: string,
  live: boolean,
): PositionMarker | null {
  const selected = itemAtPath(items, path);
  if (selected === undefined) return null;
  const own = limits(items, path);
  const hint = own.map((block) => sentence(named(selected), block, null, false, live));
  const causes = new Set(own.map((block) => block.cause));
  if (!causes.has('lock') && (isGroup(selected) || selected.kind === 'Layer')) {
    const place = selected.kind === 'Layer' ? 'layer' : 'group';
    const children = childItems(selected).map((_, index) => childPath(path, index));
    for (const { item, block, count } of childReasons(items, children)) {
      causes.add(block.cause);
      const who = count === 1 ? named(item) : `${String(count)} items`;
      hint.push(sentence(`${who} in this ${place}`, block, place, count > 1, live));
    }
  }
  if (hint.length === 0) return null;
  const glyph = GLYPHS.filter(([cause]) => causes.has(cause))
    .map(([, glyph]) => glyph)
    .join('');
  return { glyph, hint };
}

function childReasons(items: readonly Item[], children: readonly string[]) {
  const reasons = new Map<string, { item: Item; block: Block; count: number }>();
  for (const { item, path } of writtenItems(items, children)) {
    for (const block of limits(items, path)) {
      const keys = 'keys' in block ? block.keys.join(',') : '';
      const how = 'how' in block ? block.how : '';
      const key = `${block.cause}:${keys}:${how}`;
      const found = reasons.get(key);
      if (found) found.count++;
      else reasons.set(key, { item, block, count: 1 });
    }
  }
  return reasons.values();
}

export function blockedSentence(
  { item, block }: { readonly item: Item; readonly block: Block },
  live: boolean,
): string {
  return sentence(named(item), block, null, false, live);
}

function sentence(
  who: string,
  block: Block,
  place: Place,
  several: boolean,
  live: boolean,
): string {
  const separate = place === 'group' ? ' separately' : '';
  const keeps = several ? 'keep their' : 'keeps its';
  const object = several ? 'them' : 'it';
  const keys = 'keys' in block ? block.keys.join(' and ') : '';
  const values = 'keys' in block && block.keys.length > 1;
  const direction = keys === 'Left' ? ' sideways' : keys === 'Top' ? ' up or down' : '';
  switch (block.cause) {
    case 'lock':
      return place === 'layer'
        ? `${who} ${several ? 'are' : 'is'} locked, so the layer cannot be moved or resized.`
        : `${who} cannot be moved${separate}: ${several ? 'they are' : 'it is'} locked.`;
    case 'position':
      return place === 'layer'
        ? `${who}: the file lacks a numeric Left or Top, so the layer cannot be moved or resized.`
        : `${who} cannot be moved or resized${separate}: the file lacks a numeric Left or Top.`;
    case 'size':
      return `${who} ${keeps} ${keys}: the file gives no number for ${values ? 'them' : 'it'}.`;
    case 'widget': {
      const sizes = several ? 'size themselves to their content' : 'sizes itself to its content';
      return place === 'layer'
        ? `${who} ${sizes}, so the layer cannot be resized.`
        : `${who} ${keeps} size: ${several ? 'they' : 'it'} ${sizes}.`;
    }
    case 'group': {
      const group = place === 'group' ? 'the group' : `the group ${named(block.group)}`;
      if (!('how' in block))
        return `${who} cannot move${direction}${separate}: ${group} sets ${keys}.`;
      const why =
        block.how === 'stretches' ? `stretches ${object}` : `uses ${keys} to position ${object}`;
      return `${who} cannot change ${keys} when resized: ${group} ${why}.`;
    }
    case 'formula': {
      const move = block.keys[0] === 'Left' || block.keys[0] === 'Top';
      const turn = keys === 'Rotation';
      const plural = values || several;
      if (!live) {
        const edit = turn ? 'turning' : move ? 'moving' : 'resizing';
        const target = place === null ? '' : several ? ' the items' : ' the item';
        return `${who}: ${edit}${target} changes the stored ${keys}, not the ${plural ? 'formulas' : 'formula'}.`;
      }
      const sets = plural ? 'formulas set' : 'a formula sets';
      if (place === 'group' && (move || turn)) {
        const action = turn ? 'turn' : 'move';
        return `${who}: ${sets} ${several ? 'their' : 'its'} ${keys}, but ${several ? 'they' : 'it'} still ${action}${several ? '' : 's'} with the group.`;
      }
      if (turn) return `${who} cannot be turned: ${sets} Rotation.`;
      if (move)
        return place === 'layer'
          ? `${who}: ${sets} ${keys}, so the layer cannot move${direction}.`
          : `${who} cannot move${direction}: ${sets} ${keys}.`;
      return `${who} ${keeps} ${keys} when resized: ${sets} ${plural ? 'them' : 'it'}.`;
    }
  }
}

function named(item: Item): string {
  const name = itemName(item);
  return name === undefined || name === '' ? `(unnamed ${itemType(item)})` : `“${name}”`;
}
