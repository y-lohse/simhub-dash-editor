// The widget files a `WidgetItem` can show, and the change of one for another.
import { widgetCycle } from './copy-items';
import type { DashboardFile, WidgetItem } from './dashboard';
import { withSetting } from './item-settings';

export { widgetCycle };

/** The widget file `FileName` names, without regard to case. */
export function widgetFileNamed(
  widgets: readonly DashboardFile[],
  name: string | undefined,
): DashboardFile | undefined {
  const lower = name?.toLowerCase();
  return widgets.find((file) => file.fileName.toLowerCase() === lower);
}

/**
 * The item, of the file `holder`, showing the widget file `chosen`, its `InitialScreenIndex` back to
 * the first screen when `chosen` does not have the one it names. The item itself when it already
 * shows `chosen`, or when `holder` would contain itself.
 */
export function withWidgetFile(
  item: WidgetItem,
  holder: string,
  chosen: string,
  widgets: readonly DashboardFile[],
): WidgetItem {
  if (widgetCycle(widgets, holder, chosen) !== null) return item;
  const named = withSetting(item, 'FileName', chosen);
  if (named === item) return item;
  const screens = widgetFileNamed(widgets, chosen)?.dashboard.Screens?.length ?? 0;
  const index = item.props.InitialScreenIndex;
  return index === undefined || screens === 0 || (index >= 0 && index < screens)
    ? named
    : withSetting(named, 'InitialScreenIndex', 0);
}
