// What was copied, and pasting it where the user is, at the same place on screen.
import { insertCopies, widgetLoop, type Added } from '../model/copy-items';
import { childItems, itemAtPath, SCREEN } from '../model/containers';
import type { DashboardPackage } from '../model/dashboard';
import { itemsForFile } from '../model/edit-images';
import { keptOnScreen, type DrawnItems } from './item-places';

/**
 * A snapshot: later edits make new objects, so what was copied stays as it was, also when the
 * originals are changed or deleted.
 */
export interface Clipboard extends DrawnItems {
  /** The copied items' paths, all in one container, in file order. */
  readonly paths: readonly string[];
}

export type Pasted =
  | { readonly refusal: string }
  | (Added & {
      /** Why the pasted items are not where they were copied; null when they are. */
      readonly notice: string | null;
    });

/** The clipboard's items in front of everything in `container` of the `destination` screen. */
export function pasted(
  dashboardPackage: DashboardPackage,
  clipboard: Clipboard,
  destination: DrawnItems,
  container: string,
): Pasted {
  const originals = clipboard.paths.flatMap((path) => itemAtPath(clipboard.items, path) ?? []);
  const { screen, items } = destination;
  const loop = widgetLoop(dashboardPackage, screen.fileName, originals);
  if (loop !== null) {
    return {
      refusal: `A widget cannot contain itself, so “${loop}” cannot be pasted into “${screen.fileName}”.`,
    };
  }
  const holder = container === SCREEN ? undefined : itemAtPath(items, container);
  const placed = keptOnScreen(clipboard, clipboard.paths, destination, container, 'pasted');
  const index = holder === undefined ? items.length : childItems(holder).length;
  // Another file needs the images the items name.
  const carried = itemsForFile(
    dashboardPackage,
    clipboard.screen.fileName,
    screen.fileName,
    placed.items,
  );
  const added = insertCopies(
    carried.dashboardPackage,
    { ...screen, container, index },
    carried.items,
  );
  return { ...added, notice: placed.notice };
}
