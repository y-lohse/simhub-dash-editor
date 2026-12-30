import { useEffect, useRef, useState } from 'react';
import type { ItemPlace } from '../model/edit-structure';
import { deleteItems, duplicateItems, inFileOrder, splitByLock } from '../model/copy-items';
import type { DashboardPackage, Item } from '../model/dashboard';
import { canOrder, orderItems, type Order } from '../model/order-items';
import { pasted, type Clipboard } from './clipboard';
import { withFilesRenamed } from './clipboard-files';
import {
  CONTAINER_DESCRIPTIONS,
  grouped,
  ungrouped,
  ungroupRefusal,
  whyNotUngroupable,
  type ShownItems,
} from './grouping';
import { joined, type DrawnItems } from './item-places';
import type { ItemMenuEntry } from './ItemMenu';
import { currentContainer } from './item-selection';
import { itemShortcut, shortcutLabel, type Grouping, type ItemAction } from './item-shortcuts';
import { LOCKED_IN_CONTAINER, movableByLock, movedInList } from './list-move';
import { sameScreen, type ScreenRef } from './shown-screen';
import { hasOwnKeys, ignoresDelete, isTextField } from './text-field';
import { platformOf } from './use-history-keys';
import type { SelectionControl } from './use-item-selection';
import { useKeyDown } from './use-key-down';
import { usePointerHeld } from './use-pointer-held';
import type { OnEdit } from './use-setting-edit';
import { useWidgetFromItems, type WidgetFromItems } from './use-widget-from-items';

/**
 * What was selected on the version of the dashboard an action changed, for undo to bring back when
 * it returns there from one of the versions the action made.
 */
export type SelectionMemory = WeakMap<
  DashboardPackage,
  {
    readonly screen: ScreenRef;
    readonly paths: readonly string[];
    readonly made: WeakSet<DashboardPackage>;
  }
>;

interface Options {
  dashboardPackage: DashboardPackage;
  /** The shown screen's items. */
  items: readonly Item[];
  /** Those items with where they are drawn now; asked for by an action only. */
  drawn: () => ShownItems;
  selection: SelectionControl;
  /** Whether items are being dragged. */
  dragging: boolean;
  onEdit: OnEdit;
  memory: SelectionMemory;
}

export interface ItemActions {
  /** The right-click menu's entries. */
  readonly entries: readonly ItemMenuEntry[];
  /** What the menu says about its disabled entries. */
  readonly hint: string | null;
  /** What the last action could not do as asked. */
  readonly notice: string | null;
  readonly dismiss: () => void;
  /** Puts the shown screen's items at `paths`, in file order, at `place`, as dropped in the list. */
  readonly move: (paths: readonly string[], place: ItemPlace) => void;
  /** Wraps the selected items, or adds an empty container. */
  readonly wrap: (action: 'group' | 'layer') => void;
  readonly intoWidget: WidgetFromItems;
}

const LOCKED = 'Locked items, and containers holding one, cannot be cut or deleted.';

/**
 * Cut, copy, paste, duplicate, delete, reordering and grouping of the selected items, by the menu's
 * entries and by keyboard, and moving items in the list. The clipboard is the open dashboard's own.
 */
export function useItemActions({
  dashboardPackage,
  items,
  drawn,
  selection: { screenKey, selection, select },
  dragging,
  onEdit,
  memory,
}: Options): ItemActions {
  const [clipboard, setClipboard] = useState<{
    readonly copied: Clipboard;
    /** The version of the dashboard it was copied from. */
    readonly source: DashboardPackage;
  } | null>(null);
  // Shown until the next action, edit or undo.
  const [notice, setNotice] = useState<{
    screenKey: string;
    version: DashboardPackage;
    text: string;
  } | null>(null);
  const paths = selection?.paths ?? [];
  const platform = platformOf(navigator.userAgent);

  // Undo puts an earlier version back, the same object.
  const previous = useRef(dashboardPackage);
  useEffect(() => {
    const before = memory.get(dashboardPackage);
    if (before?.made.has(previous.current) === true) select(before.paths, before.screen);
    previous.current = dashboardPackage;
    // Not when only the shown screen changes, which makes `select` anew.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboardPackage, memory]);

  const tell = (text: string | null, version = dashboardPackage) => {
    setNotice(text === null ? null : { screenKey, version, text });
  };
  const change = (screen: ScreenRef, after: DashboardPackage) => {
    memory.set(dashboardPackage, { screen, paths, made: new WeakSet([after]) });
    // Worked out once, as React may apply an edit twice and both must give the same ids.
    onEdit((current) => (current === dashboardPackage ? after : current));
  };
  const add = (screen: ScreenRef, after: DashboardPackage, added: readonly string[]) => {
    change(screen, after);
    select(added);
  };

  const copy = (screen: DrawnItems, copied: readonly string[]) => {
    setClipboard({
      copied: { ...screen, paths: inFileOrder(copied) },
      source: dashboardPackage,
    });
  };
  const run = (action: ItemAction) => {
    const screen = drawn();
    tell(null);
    if (action === 'paste') {
      if (clipboard === null) return;
      const copied = withFilesRenamed(clipboard.copied, clipboard.source, dashboardPackage);
      const result = pasted(dashboardPackage, copied, screen, currentContainer(paths));
      if ('refusal' in result) {
        tell(result.refusal);
        return;
      }
      add(screen.screen, result.dashboardPackage, result.paths);
      tell(result.notice, result.dashboardPackage);
      return;
    }
    if (isGrouping(action)) {
      // Places taken from another version of the items would move them.
      if (paths.length > 0 && !screen.current) return;
      const { added, notice: said } =
        action === 'ungroup'
          ? ungrouped(dashboardPackage, screen, paths)
          : grouped(dashboardPackage, action === 'group' ? 'GroupItem' : 'Layer', screen, paths);
      if (added !== null) add(screen.screen, added.dashboardPackage, added.paths);
      tell(said, added?.dashboardPackage);
      return;
    }
    if (paths.length === 0) return;
    if (isOrder(action)) {
      const after = orderItems(dashboardPackage, screen.screen, paths, action);
      // The selection follows its items by itself.
      if (after !== dashboardPackage) change(screen.screen, after);
    } else if (action === 'copy') {
      copy(screen, paths);
    } else if (action === 'duplicate') {
      const result = duplicateItems(dashboardPackage, screen.screen, paths);
      add(screen.screen, result.dashboardPackage, result.paths);
    } else {
      const { free, locked } = splitByLock(screen.items, paths);
      const after = deleteItems(dashboardPackage, screen.screen, free);
      if (locked.length > 0) tell(LOCKED, after);
      if (free.length === 0) return;
      if (action === 'cut') copy(screen, free);
      change(screen.screen, after);
    }
  };

  const move = (moved: readonly string[], place: ItemPlace) => {
    const source = drawn();
    const to = { fileName: place.fileName, screenIndex: place.screenIndex };
    const { main, widgets } = dashboardPackage;
    const file = [main, ...widgets].find(({ fileName }) => fileName === to.fileName);
    // Another screen is not drawn, and needs no outlines: the items land on the screen itself.
    const destination = sameScreen(to, source.screen)
      ? source
      : { screen: to, items: file?.dashboard.Screens?.[to.screenIndex]?.Items ?? [], outlines: [] };
    tell(null);
    const result = movedInList(dashboardPackage, source, moved, destination, place);
    if ('refusal' in result) {
      tell(result.refusal);
      return;
    }
    if (result.dashboardPackage !== dashboardPackage) {
      change(source.screen, result.dashboardPackage);
      select(result.paths, to);
    }
    tell(result.notice, result.dashboardPackage);
  };

  const intoWidget = useWidgetFromItems({
    dashboardPackage,
    items,
    paths,
    drawn,
    add: (screen, added) => {
      add(screen, added.dashboardPackage, added.paths);
    },
    tell,
  });

  const pressed = usePointerHeld();

  useKeyDown(
    (event) => {
      const action = itemShortcut(event, platformOf(navigator.userAgent));
      if (action === null || isTextField(event.target) || hasOwnKeys(event.target)) return;
      if (action === 'delete' && ignoresDelete(event.target)) return;
      // Also when nothing is done with it: the browser would offer to bookmark the page, or go
      // back; or to find the next match.
      if (
        action === 'duplicate' ||
        isGrouping(action) ||
        (isOrder(action) && (event.ctrlKey || event.metaKey))
      ) {
        event.preventDefault();
      }
      if (dragging || pressed.current) return;
      if (document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
      const needsItems = action !== 'paste' && action !== 'group' && action !== 'layer';
      if (action === 'paste' ? clipboard === null : needsItems && paths.length === 0) return;
      // Selected page text is what the user means to copy.
      if ((action === 'copy' || action === 'cut') && window.getSelection()?.isCollapsed === false) {
        return;
      }
      event.preventDefault();
      if (!event.repeat) run(action);
    },
    { capture: true },
  );

  const locked = paths.length > 0 && splitByLock(items, paths).free.length === 0;
  const entry = (action: ItemAction, label: string, disabled: boolean): ItemMenuEntry => ({
    label,
    shortcut: shortcutLabel(action, platform),
    disabled,
    run: () => {
      run(action);
    },
  });
  const none = paths.length === 0;
  const held = !none && movableByLock(items, paths).length === 0;
  const stuck = paths.every((path) => whyNotUngroupable(items, path) !== null);
  const hints = [
    locked ? LOCKED : null,
    held ? LOCKED_IN_CONTAINER : null,
    stuck ? ungroupRefusal(items, paths) : null,
  ];
  const order = (action: Order, label: string) =>
    entry(action, label, !canOrder(items, paths, action));
  return {
    move,
    entries: [
      entry('cut', 'Cut', none || locked),
      entry('copy', 'Copy', none),
      entry('paste', 'Paste', clipboard === null),
      entry('duplicate', 'Duplicate', none),
      entry('delete', 'Delete', none || locked),
      order('front', 'Bring to front'),
      order('forward', 'Bring forward'),
      order('backward', 'Send backward'),
      order('back', 'Send to back'),
      { ...entry('group', 'Group', held), description: CONTAINER_DESCRIPTIONS.group },
      { ...entry('layer', 'Layer', held), description: CONTAINER_DESCRIPTIONS.layer },
      entry('ungroup', 'Ungroup', stuck),
      intoWidget.entry,
    ],
    intoWidget: intoWidget.dialog,
    wrap: run,
    hint: joined(hints),
    notice:
      notice?.screenKey === screenKey && notice.version === dashboardPackage ? notice.text : null,
    dismiss: () => {
      setNotice(null);
    },
  };
}

function isGrouping(action: ItemAction): action is Grouping {
  return action === 'group' || action === 'layer' || action === 'ungroup';
}

function isOrder(action: ItemAction): action is Order {
  return ['front', 'forward', 'backward', 'back'].includes(action);
}
