// What the live state holds of the values a `WidgetItem` passes and of its widget's own ones.
import type { DashboardFile, DashboardVariable } from '../model/dashboard';
import { variableIdentity } from '../model/variable-identity';
import { computedValue } from './dashboard-variables';
import {
  itemKey,
  passedKey,
  screenKey,
  widgetKey,
  type BindingResult,
  type ItemLocation,
} from './item-inspection';
import type { LiveState } from './live-state';

const keyAt = ({ fileName, screen, path, ids }: ItemLocation) =>
  itemKey(ids.at(-1), screenKey(fileName, screen), path, '');

/** The last computation of the passed `variable`, at `index` of the item's; null when it had none. */
export function passedResult(
  state: LiveState,
  location: ItemLocation,
  variable: DashboardVariable | undefined,
  index: number,
): BindingResult | null {
  const key = passedKey(keyAt(location), variableIdentity(variable, index));
  const current = state.variables.get(key);
  if (current?.computed !== true) return null;
  const { value, problems, failure, failed } = current;
  // A formula that failed leaves the value it had, which starts as null.
  const kept = typeof value === 'object' ? undefined : value;
  return {
    ...(failed === true ? { value: kept } : { result: value }),
    problems,
    ...(failure && { failure }),
  };
}

/** The value of the variable at `index` of the widget `file` in the item's own copy of it. */
export function widgetValue(
  state: LiveState,
  location: ItemLocation,
  file: DashboardFile,
  index: number,
): BindingResult | null {
  const widget = state.widgets.get(widgetKey(keyAt(location), file));
  const current = widget && computedValue(widget.state, file, index);
  if (current === undefined) return null;
  const { value, failure } = current;
  return {
    ...(failure === undefined ? { result: value } : {}),
    problems: failure === undefined ? [] : [failure.reason],
  };
}
