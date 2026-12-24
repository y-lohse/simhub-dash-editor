// The widget files a `WidgetItem` can show, and the change of one for another.
import { childItems } from './containers';
import type { DashboardFile, Item, WidgetItem } from './dashboard';
import { withSetting } from './item-settings';

/** The widget file `FileName` names, without regard to case. */
export function widgetFileNamed(
  widgets: readonly DashboardFile[],
  name: string | undefined,
): DashboardFile | undefined {
  const lower = name?.toLowerCase();
  return widgets.find((file) => file.fileName.toLowerCase() === lower);
}

/**
 * The file names from `chosen` to `holder` when an item of the file `holder` showing `chosen` would
 * make `holder` contain itself; null when it would not.
 */
export function widgetCycle(
  widgets: readonly DashboardFile[],
  holder: string,
  chosen: string,
): string[] | null {
  const seen = new Set<string>();
  const chain = (name: string): string[] | null => {
    if (name.toLowerCase() === holder.toLowerCase()) return [name];
    const file = widgetFileNamed(widgets, name);
    if (file === undefined || seen.has(file.fileName)) return null;
    seen.add(file.fileName);
    for (const next of shownFiles(file)) {
      const rest = chain(next);
      if (rest !== null) return [file.fileName, ...rest];
    }
    return null;
  };
  return chain(chosen);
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

/** The `FileName`s the widgets of any screen of `file` show, at any depth. */
function shownFiles(file: DashboardFile): string[] {
  const names = (items: readonly Item[]): string[] =>
    items.flatMap((item) => [
      ...(item.kind === 'WidgetItem' && item.props.FileName !== undefined
        ? [item.props.FileName]
        : []),
      ...names(childItems(item)),
    ]);
  return (file.dashboard.Screens ?? []).flatMap((screen) => names(screen.Items ?? []));
}
