import { toDouble } from '../formula/conversions';
import { formatProblem } from '../formula/format-fit';
import { formatValue } from '../formula/format-value';
import type { FormulaValue } from '../formula/values';
import { formatFailure, type LiveValue } from '../live/convert-result';
import { bindingResult, type BindingResult, type ItemLocation } from '../live/item-inspection';
import type { LiveState } from '../live/live-state';
import { passedState } from '../live/received-values';
import type { Item, JsonObject, WidgetItem } from '../model/dashboard';
import { passedName } from '../model/received-values';
import { formatVariableValue } from './variable-display';

/** A binding's last computation as the inspector shows it; null when it never computed. */
export interface ShownResult {
  /** The formula's result, formatted; null when it failed. */
  readonly result: string | null;
  /** The result's kind in plain words; null when the formula failed. */
  readonly type: string | null;
  /**
   * The property's value when it says more than the result (formatted, converted, or kept from an
   * earlier frame after a failure); null otherwise.
   */
  readonly value: string | null;
  /**
   * What the setting gets, written as its own field shows it; for a value that is no setting's, the
   * value. Null when there is none.
   */
  readonly gets: string | null;
  /** The property's value when it is a boolean; null otherwise. */
  readonly on: boolean | null;
  /** The result as a colour scale reads it; null when it is no finite number. */
  readonly number: number | null;
  readonly problems: readonly string[];
  /** Why the formula failed, to mark it in the text; its reason is one of `problems`. */
  readonly failure?: BindingResult['failure'];
  /** For a result written with a format code. */
  readonly format?: {
    /** What is wrong with the code for this result; null when nothing is. */
    readonly problem: string | null;
    /** The one of `problems` that says the same; null when the frame lists none. */
    readonly reason: string | null;
  };
}

export interface ShownInspection {
  /** By bound property, in the order asked. */
  readonly results: readonly (ShownResult | null)[];
}

/**
 * The item's formulas of `properties`, bound to a setting or passed to its widget, as the live state
 * holds them.
 */
export function inspectItem(
  state: LiveState,
  location: ItemLocation,
  item: Item,
  properties: readonly string[],
): ShownInspection {
  return {
    results: properties.map((property) => {
      const name = item.kind === 'WidgetItem' ? passedName(property) : null;
      if (item.kind === 'WidgetItem' && name !== null) {
        return passedResult(state, location, item, name);
      }
      const found = bindingResult(state, location, property);
      return found === null ? null : shownResult(found);
    }),
  };
}

function passedResult(
  state: LiveState,
  location: ItemLocation,
  item: WidgetItem,
  name: string,
): ShownResult | null {
  const found = passedState(state, location, item, name);
  if (found === undefined) return null;
  const { value: result, problems, failure, failed } = found;
  const shown = shownResult({ result, problems, ...(failure && { failure }) });
  // A formula that failed leaves the value it had, which is what `result` then is.
  const gets = result === undefined ? null : plainText(result);
  return failed === true
    ? { ...shown, result: null, type: null, value: shown.result, gets }
    : { ...shown, gets };
}

/** A screen formula sets no setting: its result is shown, and the screen gets on or off. */
export function shownScreenResult(found: BindingResult): ShownResult {
  const gets = found.value === undefined ? null : settingText(found.value);
  return { ...shownResult({ ...found, value: undefined }), gets };
}

export function shownResult(found: BindingResult): ShownResult {
  const { result, value, problems, failure } = found;
  const resultText = result === undefined ? null : formatVariableValue(result);
  const valueText = value === undefined ? null : formatLiveValue(value);
  const format = shownFormat(found);
  // With a format code the text is shown as written, also when it reads like the result.
  const same =
    format === undefined &&
    (valueText === resultText || (typeof value === 'string' && value === resultText));
  const type = result === undefined ? null : typeName(result);
  const on = typeof value === 'boolean' ? value : null;
  const read = result === undefined || result === null ? undefined : toDouble(result);
  const number = read !== undefined && Number.isFinite(read) ? read : null;
  // A failed binding without a kept value gets nothing, whatever its formula gave.
  const gets =
    value !== undefined
      ? settingText(value)
      : result === undefined || problems.length > 0
        ? null
        : plainText(result);
  const differs = same ? null : valueText;
  const shown = { result: resultText, type, value: differs, gets, on, number, problems };
  return { ...shown, ...(failure && { failure }), ...(format && { format }) };
}

function shownFormat({ result, format: code }: BindingResult): ShownResult['format'] {
  if (result === undefined || code === undefined || code === '') return undefined;
  const written = formatValue(result, code);
  return {
    problem: formatProblem(result, code),
    reason: typeof written === 'string' ? null : formatFailure(code, written.reason),
  };
}

function typeName(value: FormulaValue): string {
  if (value === null) return 'nothing';
  if (typeof value === 'string') return 'text';
  if (typeof value === 'boolean') return 'true/false';
  if (value.kind === 'date') return 'date';
  return value.kind === 'timespan' ? 'duration' : 'number';
}

/** A property value as text, a brush as its colour. */
export function formatLiveValue(value: LiveValue): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(brushColour(value) ?? value);
}

/** A property value as the field of its setting shows it. */
function settingText(value: LiveValue): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return String(value);
  return brushColour(value) ?? JSON.stringify(value);
}

function brushColour(value: JsonObject): string | undefined {
  const brush = value['SolidColorBrush'];
  if (typeof brush !== 'object' || brush === null || Array.isArray(brush)) return undefined;
  const color = brush['@Color'];
  return typeof color === 'string' ? color : undefined;
}

/** A formula's value without the quotes of a text; empty for none. */
function plainText(value: FormulaValue): string {
  if (value === null) return '';
  return typeof value === 'string' ? value : formatVariableValue(value);
}

export function sameInspection(a: ShownInspection, b: ShownInspection): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
