import { useEffect, useRef, useState } from 'react';
import { deleteItems, duplicateItems, inFileOrder, splitByLock } from '../model/copy-items';
import type { DashboardPackage, Item } from '../model/dashboard';
import { pasted, type Clipboard, type DrawnItems } from './clipboard';
import type { ItemMenuEntry } from './ItemMenu';
import { currentContainer } from './item-selection';
import { itemShortcut, shortcutLabel, type ItemAction } from './item-shortcuts';
import type { ScreenRef } from './shown-screen';
import { isTextField } from './text-field';
import { platformOf } from './use-history-keys';
import type { SelectionControl } from './use-item-selection';
import type { OnEdit } from './use-setting-edit';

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
  drawn: () => DrawnItems;
  selection: SelectionControl;
  preview: boolean;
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
}

const LOCKED = 'Locked items, and containers holding one, cannot be cut or deleted.';

/**
 * Cut, copy, paste, duplicate and delete of the selected items, by the menu's entries and by
 * keyboard. The clipboard is the open dashboard's own.
 */
export function useItemActions({
  dashboardPackage,
  items,
  drawn,
  selection: { screenKey, selection, select },
  preview,
  dragging,
  onEdit,
  memory,
}: Options): ItemActions {
  const [clipboard, setClipboard] = useState<Clipboard | null>(null);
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
    setClipboard({ ...screen, paths: inFileOrder(copied) });
  };
  const run = (action: ItemAction) => {
    const screen = drawn();
    tell(null);
    if (action === 'paste') {
      if (clipboard === null) return;
      const result = pasted(dashboardPackage, clipboard, screen, currentContainer(paths));
      if ('refusal' in result) {
        tell(result.refusal);
        return;
      }
      add(screen.screen, result.dashboardPackage, result.paths);
      tell(result.notice, result.dashboardPackage);
      return;
    }
    if (paths.length === 0) return;
    if (action === 'copy') {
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

  const latestRun = useRef(run);
  const idle = useRef({ paths, clipboard, dragging, preview });
  useEffect(() => {
    latestRun.current = run;
    idle.current = { paths, clipboard, dragging, preview };
  });

  useEffect(() => {
    // Also a box being drawn or the canvas panned: no key may change what is under the pointer.
    let pressed = false;
    const press = (event: PointerEvent) => {
      if (event.button === 0) pressed = true;
    };
    const release = () => {
      pressed = false;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const action = itemShortcut(event, platformOf(navigator.userAgent));
      if (action === null || isTextField(event.target)) return;
      // Also when nothing is done with it: the browser would offer to bookmark the page.
      if (action === 'duplicate') event.preventDefault();
      const now = idle.current;
      if (now.preview || now.dragging || pressed) return;
      if (document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
      if (action === 'paste' ? now.clipboard === null : now.paths.length === 0) return;
      // Selected page text is what the user means to copy.
      if ((action === 'copy' || action === 'cut') && window.getSelection()?.isCollapsed === false) {
        return;
      }
      event.preventDefault();
      if (!event.repeat) latestRun.current(action);
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', press, true);
    for (const type of ['pointerup', 'pointercancel', 'contextmenu', 'blur']) {
      window.addEventListener(type, release, true);
    }
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', press, true);
      for (const type of ['pointerup', 'pointercancel', 'contextmenu', 'blur']) {
        window.removeEventListener(type, release, true);
      }
    };
  }, []);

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
  return {
    entries: [
      entry('cut', 'Cut', none || locked),
      entry('copy', 'Copy', none),
      entry('paste', 'Paste', clipboard === null),
      entry('duplicate', 'Duplicate', none),
      entry('delete', 'Delete', none || locked),
    ],
    hint: locked ? LOCKED : null,
    notice:
      notice?.screenKey === screenKey && notice.version === dashboardPackage && !preview
        ? notice.text
        : null,
    dismiss: () => {
      setNotice(null);
    },
  };
}
