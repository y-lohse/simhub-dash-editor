// Where the formula editor's suggestions offer to insert a colour.
import { colourPlace } from '../formula/colour-literals';
import { completionContext } from '../formula/cursor-context';

export const INSERT_COLOUR = 'Insert colour…';

/** What can be typed to find the offer. */
const FOUND_BY = ['insert colour', 'colour', 'color'];

export interface ColourOffer {
  /** The offsets the colour is written over. */
  readonly from: number;
  readonly to: number;
  /** Whether a colour belongs there, which lists the offer first. */
  readonly expected: boolean;
}

/** `selectedTo` is the end of what is selected from `position` on, such as a placeholder. */
export function colourOffer(
  source: string,
  position: number,
  selectedTo: number,
  explicit: boolean,
  colourSetting: boolean,
): ColourOffer | null {
  const context = completionContext(source, position, explicit);
  if (context?.kind !== 'name') return null;
  const typed = context.typed.toLowerCase();
  if (typed !== '' && !FOUND_BY.some((words) => words.startsWith(typed))) return null;
  const to = Math.max(position, selectedTo);
  const place = colourPlace(source, context.from, to, colourSetting);
  return place === null ? null : { from: context.from, to, expected: place === 'expected' };
}
