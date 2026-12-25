// What the live state holds of the values a `WidgetItem` passes and of its widget's own ones.
import type { DashboardFile, WidgetItem } from '../model/dashboard';
import { passedBy, passedValue } from '../model/received-values';
import { variableIdentity } from '../model/variable-identity';
import { computedValue } from './dashboard-variables';
import { itemKey, passedKey, screenKey, widgetKey, type ItemLocation } from './item-inspection';
import type { LiveState, VariableState } from './live-state';

const keyAt = ({ fileName, screen, path, ids }: ItemLocation) =>
  itemKey(ids.at(-1), screenKey(fileName, screen), path, '');

/**
 * The last computation of the value the item passes under the name; undefined when it had none. One
 * that failed keeps the value it had.
 */
export function passedState(
  state: LiveState,
  location: ItemLocation,
  item: WidgetItem,
  name: string,
): Pick<VariableState, 'value' | 'problems' | 'failure' | 'failed'> | undefined {
  const variable = passedValue(item, name);
  const index = variable === undefined ? -1 : passedBy(item).indexOf(variable);
  const key = passedKey(keyAt(location), variableIdentity(variable, index));
  const current = state.variables.get(key);
  return current?.computed === true ? current : undefined;
}

/** As `computedValue`, for a variable of the widget `file` in the item's own copy of it. */
export function widgetValue(
  state: LiveState,
  location: ItemLocation,
  file: DashboardFile,
  index: number,
): ReturnType<typeof computedValue> {
  const widget = state.widgets.get(widgetKey(keyAt(location), file));
  return widget && computedValue(widget.state, file, index);
}
