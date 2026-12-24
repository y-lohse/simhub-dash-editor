import { useCallback, useEffect, useRef, useState } from 'react';
import { itemAtPath } from '../model/containers';
import { ITEM_ID, type Item } from '../model/dashboard';
import { updateItem } from '../model/edit-dashboard';
import { formulaBinding } from '../model/edit-formula';
import { isLocked } from '../model/item-lock';
import type { Gesture } from './history';
import { textareaText } from './line-endings';
import type { ScreenRef } from './shown-screen';
import { withTypedText } from './typed-text';
import { useKeyDown } from './use-key-down';
import type { OnEdit } from './use-setting-edit';

/** Marks the field, for a press on it not to end the edit. */
export const TEXT_EDITOR_ATTRIBUTE = 'data-text-editor';

interface Session {
  readonly screenKey: string;
  readonly path: string;
  readonly id: number | undefined;
  /** Every change of the session is one undo step. */
  readonly gesture: Gesture;
  /** The item as it was before the first change. */
  before: Item | null;
}

export interface TextEdit {
  /** The text being typed, as a textarea holds it; null without one. */
  readonly editing: { readonly path: string; readonly text: string } | null;
  /**
   * Starts typing in the text at `path`, the only selected item; what is typed joins the step of
   * `gesture`. For a text a formula sets, live mode opens the formula instead. False when nothing
   * can be done with the item.
   */
  readonly open: (path: string, gesture: Gesture) => boolean;
  readonly write: (typed: string) => void;
  readonly finish: () => void;
}

interface Options {
  screen: ScreenRef;
  /** The shown screen's items. */
  items: readonly Item[];
  selected: readonly string[];
  preview: boolean;
  /** Whether formulas set what is drawn. */
  live: boolean;
  onEdit: OnEdit;
  onOpenFormula: () => void;
}

/** Typing in a text on the canvas, started by `open` or by Enter on a selected text. */
export function useTextEdit({
  screen: { fileName, screenIndex },
  items,
  selected,
  preview,
  live,
  onEdit,
  onOpenFormula,
}: Options): TextEdit {
  const [session, setSession] = useState<Session | null>(null);
  const screenKey = `${fileName}/${String(screenIndex)}`;
  const editable = (path: string) => {
    const item = itemAtPath(items, path);
    return !preview && item?.kind === 'TextItem' && !isLocked(items, path) ? item : null;
  };
  const byFormula = (item: Item) => live && formulaBinding(item, 'Text') !== undefined;

  // Another screen, selection or mode, or the item is gone.
  const found = session === null ? null : editable(session.path);
  const item =
    session !== null &&
    found !== null &&
    session.screenKey === screenKey &&
    selected.length === 1 &&
    selected[0] === session.path &&
    found[ITEM_ID] === session.id &&
    !byFormula(found)
      ? found
      : null;
  if (session !== null && item === null) setSession(null);

  const open = (path: string, gesture: Gesture) => {
    const opened = editable(path);
    if (opened === null) return false;
    if (byFormula(opened)) onOpenFormula();
    else setSession({ screenKey, path, id: opened[ITEM_ID], gesture, before: null });
    return true;
  };

  const write = (typed: string) => {
    if (session === null) return;
    onEdit(
      (current) =>
        updateItem(current, fileName, screenIndex, session.path, (written) => {
          session.before ??= written;
          return withTypedText(written, session.before, typed);
        }),
      session.gesture,
    );
  };

  const finish = useCallback(() => {
    setSession(null);
  }, []);

  // Also on what takes no focus, which would leave the field focused.
  const typing = item !== null;
  const latestFinish = useRef(finish);
  useEffect(() => {
    if (!typing) return;
    const onPress = ({ target }: PointerEvent) => {
      if (target instanceof Element && target.hasAttribute(TEXT_EDITOR_ATTRIBUTE)) return;
      latestFinish.current();
    };
    window.addEventListener('pointerdown', onPress, true);
    return () => {
      window.removeEventListener('pointerdown', onPress, true);
    };
  }, [typing]);

  useKeyDown((event) => {
    if (event.key !== 'Enter' || event.defaultPrevented || event.repeat || event.isComposing)
      return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    // Anything focused, in the list, a field, a button, has its own use for Enter.
    if (event.target !== document.body) return;
    if (document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
    const [path, ...others] = selected;
    // The same key must not add a line to the field it opens.
    if (path !== undefined && others.length === 0 && open(path, Symbol())) event.preventDefault();
  });

  return {
    editing:
      item?.kind === 'TextItem' && session !== null
        ? { path: session.path, text: textareaText(item.props.Text ?? '') }
        : null,
    open,
    write,
    finish,
  };
}
