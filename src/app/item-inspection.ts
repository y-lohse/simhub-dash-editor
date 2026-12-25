import type { FormulaValue } from '../formula/values';
import {
  bindingResult,
  refreshStatus,
  type BindingResult,
  type ItemLocation,
  type RefreshStatus,
} from '../live/item-inspection';
import type { LiveValue } from '../live/convert-result';
import type { LiveState } from '../live/live-state';
import { passedState } from '../live/received-values';
import type { Item, WidgetItem } from '../model/dashboard';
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
  /** The property's value when it is a boolean; null otherwise. */
  readonly on: boolean | null;
  readonly problems: readonly string[];
  /** Why the formula failed, to mark it in the text; its reason is one of `problems`. */
  readonly failure?: BindingResult['failure'];
}

export interface ShownInspection {
  /** By bound property, in the order asked. */
  readonly results: readonly (ShownResult | null)[];
  readonly refresh: string;
}

/**
 * The item's formulas of `properties`, bound to a setting or passed to its widget, and its refresh
 * limit, as the live state holds them.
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
    refresh: refreshText(refreshStatus(state, location)),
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
  // A formula that failed leaves the value it had.
  return failed === true ? { ...shown, result: null, type: null, value: shown.result } : shown;
}

export function shownResult({ result, value, problems, failure }: BindingResult): ShownResult {
  const resultText = result === undefined ? null : formatVariableValue(result);
  const valueText = value === undefined ? null : formatLiveValue(value);
  const same = valueText === resultText || (typeof value === 'string' && value === resultText);
  const type = result === undefined ? null : typeName(result);
  const on = typeof value === 'boolean' ? value : null;
  const shown = { result: resultText, type, value: same ? null : valueText, on, problems };
  return { ...shown, ...(failure && { failure }) };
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
  const brush = value['SolidColorBrush'];
  if (typeof brush === 'object' && brush !== null && !Array.isArray(brush)) {
    const color = brush['@Color'];
    if (typeof color === 'string') return JSON.stringify(color);
  }
  return JSON.stringify(value);
}

export function refreshText({ limited, keptBy }: RefreshStatus): string {
  if (!limited) return 'No refresh limit.';
  switch (keptBy) {
    case null:
      return 'Computed on the last frame (refresh limited).';
    case 'item':
      return 'Kept by its refresh limit on the last frame.';
    case 'container':
      return "Kept by a containing item's refresh limit on the last frame.";
    case 'screen':
      return "Kept by the screen's refresh limit on the last frame.";
  }
}

export function sameInspection(a: ShownInspection, b: ShownInspection): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
