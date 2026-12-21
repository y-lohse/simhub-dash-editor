// How SimHub blinks an item: docs/format/simhub-item-model.md, "Blinking in a frame".
import type { ItemBaseProps } from '../model/dashboard';
import { effective, ITEM_DEFAULTS } from '../model/defaults';

/** Whether an item is drawn at this moment of its blinking, or why it cannot blink. */
export type BlinkPhase = 'on' | 'off' | { readonly reason: string };

/** The phase at `nowMs` of an item with the given computed props. */
export function blinkPhase(props: ItemBaseProps<string>, nowMs: number): BlinkPhase {
  if (props.BlinkEnabled !== true) return 'on';
  const delay = effective(props, ITEM_DEFAULTS, 'BlinkDelay');
  if (!(delay > 0)) {
    return {
      reason: `a BlinkDelay of ${String(delay)} ms is not a half-period the editor can blink with, so the item does not blink`,
    };
  }
  const firstHalf = Math.floor(nowMs / delay) % 2 === 0;
  return firstHalf !== effective(props, ITEM_DEFAULTS, 'BlinkPhasisInverted') ? 'on' : 'off';
}
