import { useEffect, useRef, useState } from 'react';
import { itemAtPath } from '../model/containers';
import { ITEM_ID, type DashboardPackage, type ItemId } from '../model/dashboard';
import { addItem, newItem, newItemName, type NewItemKind } from '../model/new-items';
import type { Box } from '../renderer/geometry';
import type { AddTarget } from './add-target';
import type { Gesture } from './history';
import type { ScreenRef } from './shown-screen';
import type { SelectionControl } from './use-item-selection';
import type { TextEdit } from './use-text-edit';
import type { OnEdit } from './use-setting-edit';

/** The settings whose list a new item opens, by the label of their field. */
const LISTS: Partial<Record<NewItemKind, string>> = {
  ImageItem: 'input[aria-label="Image"]',
  WidgetItem: 'select[aria-label="Widget file"]',
};

interface Options {
  dashboardPackage: DashboardPackage;
  offeredFonts: readonly string[];
  screen: ScreenRef;
  selection: SelectionControl;
  textEdit: TextEdit;
  /** The id of the item whose settings are shown; undefined without one. */
  inspectedId: ItemId | undefined;
  onEdit: OnEdit;
  /** Brings the settings into view. */
  onPlaced: () => void;
}

export interface AddItem {
  readonly place: (kind: NewItemKind, target: AddTarget, box: Box, drawn: boolean) => void;
  /** Why the last item is not where it was asked for. */
  readonly notice: string | null;
  readonly dismiss: () => void;
}

/** What is left to do once the added item is there. */
interface Pending {
  readonly version: DashboardPackage;
  readonly kind: NewItemKind;
  readonly path: string;
  readonly id: ItemId | undefined;
  /** The adding's undo step, which the first text typed joins. */
  readonly gesture: Gesture;
}

/** Adds an item to the shown screen, selects it and starts on what it still lacks. */
export function useAddItem({
  dashboardPackage,
  offeredFonts,
  screen: { fileName, screenIndex },
  selection: { screenKey, select },
  textEdit,
  inspectedId,
  onEdit,
  onPlaced,
}: Options): AddItem {
  const pending = useRef<Pending | null>(null);
  const [notice, setNotice] = useState<{
    screenKey: string;
    version: DashboardPackage;
    text: string;
  } | null>(null);

  const place = (kind: NewItemKind, target: AddTarget, box: Box, drawn: boolean) => {
    const on = { fileName, screenIndex, container: target.container };
    const item = newItem(kind, newItemName(dashboardPackage, on, kind), box, drawn, offeredFonts);
    // Worked out once, as React may apply an edit twice and both must give the same ids.
    const added = addItem(dashboardPackage, on, item);
    const version = added.dashboardPackage;
    const gesture = Symbol();
    onEdit((current) => (current === dashboardPackage ? version : current), gesture);
    select([added.path]);
    onPlaced();
    const file = [version.main, ...version.widgets].find((found) => found.fileName === fileName);
    const items = file?.dashboard.Screens?.[screenIndex]?.Items ?? [];
    const id = itemAtPath(items, added.path)?.[ITEM_ID];
    pending.current = { version, kind, path: added.path, id, gesture };
    setNotice(
      target.locked === null
        ? null
        : {
            screenKey,
            version,
            text: `“${target.locked}” is locked, so the new item was added outside it.`,
          },
    );
  };

  // After every render: the field to open appears some renders after the item does.
  useEffect(() => {
    const next = pending.current;
    if (next === null) return;
    if (dashboardPackage !== next.version) {
      pending.current = null;
      return;
    }
    if (next.kind === 'TextItem') {
      pending.current = null;
      textEdit.open(next.path, next.gesture);
      return;
    }
    const selector = LISTS[next.kind];
    if (selector === undefined) {
      pending.current = null;
      return;
    }
    if (inspectedId !== next.id) return;
    const field = document.querySelector(`[aria-label="Inspected item"] ${selector}`);
    if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) return;
    pending.current = null;
    openList(field);
  });

  return {
    place,
    notice:
      notice?.screenKey === screenKey && notice.version === dashboardPackage ? notice.text : null,
    dismiss: () => {
      setNotice(null);
    },
  };
}

function openList(field: HTMLInputElement | HTMLSelectElement): void {
  field.focus();
  // Esc also leaves the field, so that the canvas has the keys again, Undo among them.
  const leave = (event: Event) => {
    if (event instanceof KeyboardEvent && event.key === 'Escape') field.blur();
  };
  field.addEventListener('keydown', leave);
  field.addEventListener(
    'blur',
    () => {
      field.removeEventListener('keydown', leave);
    },
    { once: true },
  );
  if (field instanceof HTMLInputElement) {
    field.click();
    return;
  }
  try {
    field.showPicker();
  } catch {
    // Refused without a recent press; the focused list opens with a key.
  }
}
