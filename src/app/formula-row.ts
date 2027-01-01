// What the one-line row of a setting with a formula shows.
import { parseColor } from '../model/color';
import type { SettingValue } from '../model/item-settings';
import { settingText, type ShownResult } from './item-inspection';

export interface RowValue {
  /** What the setting gets, on one line; empty when there is nothing. */
  readonly text: string;
  /** The colour of the swatch; null without one. */
  readonly swatch: string | null;
  /** Why the formula failed; null when it didn't. */
  readonly failure: string | null;
  /** The reason of a failure, else the value with its line breaks. */
  readonly tooltip: string;
}

/**
 * `problems` are the frame's, said for a formula that never computed; `colour` is whether the
 * setting is one; `written` is what the file has, which a setting keeps until its formula first
 * gives it something.
 */
export function rowValue(
  result: ShownResult | null,
  problems: readonly string[],
  colour: boolean,
  written?: SettingValue,
): RowValue {
  const reasons = result === null ? problems : result.problems;
  const failure =
    reasons.length > 0
      ? reasons.join('\n')
      : result !== null && result.result === null && result.gets === null
        ? 'The formula has an error.'
        : null;
  const kept = failure === null || written === undefined ? '' : settingText(written);
  const gets = result?.gets ?? kept;
  return {
    text: gets.replace(/\r\n|\r|\n/g, ' '),
    swatch: colour && parseColor(gets) !== null ? gets : null,
    failure,
    tooltip: failure ?? gets,
  };
}
