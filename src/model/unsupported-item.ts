// What may be written to an item of an unknown type: docs/decisions/0005-model-representation.md.
import type { OpaqueItem } from './dashboard';
import { writtenPosition } from './move-items';

export type BoxKey = 'Left' | 'Top' | 'Width' | 'Height';

/**
 * Why a key of the item's box cannot change: the item has no readable position, or not this key as
 * a number. Null when it can.
 */
export function whyNotWritable(item: OpaqueItem, key: BoxKey): 'position' | 'value' | null {
  if (writtenPosition(item) === null) return 'position';
  return typeof item.props[key] === 'number' ? null : 'value';
}
