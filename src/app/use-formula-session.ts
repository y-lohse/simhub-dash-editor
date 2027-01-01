import { useCallback, useState } from 'react';
import { itemAtPath } from '../model/containers';
import { ITEM_ID, type Binding, type Item } from '../model/dashboard';
import { updateItem } from '../model/edit-dashboard';
import { withFormatString } from '../model/edit-formula';
import { itemFormula, withItemFormula, withoutItemFormula } from '../model/item-formulas';
import type { Gesture } from './history';
import { rewrittenFormula } from './rewritten-formula';
import type { InspectedItem } from './use-item-inspection';
import type { OnEdit } from './use-setting-edit';

interface Session {
  /** `InspectedItem.key` of the item: the session never writes to another one. */
  readonly key: string;
  readonly property: string;
  /** Every change of the session is one undo step. */
  readonly gesture: Gesture;
  /** The setting had no formula when the session started. */
  readonly added: boolean;
  /** The item has the formula, so losing it ends the session. */
  readonly bound: boolean;
  /** The place of the formula last asked for. */
  readonly reveal: { readonly position: number } | null;
}

export interface FormulaSession {
  /** The property whose formula is open, null when the editor is closed. */
  readonly property: string | null;
  readonly binding: Binding | undefined;
  /**
   * Opens the formula of a property of the inspected item, at `position` of its text when given;
   * empty for a setting without one.
   */
  readonly open: (property: string, position?: number) => void;
  /** ƒ: opens the formula, or closes it when it is the open one. */
  readonly toggle: (property: string) => void;
  readonly reveal: Session['reveal'];
  /** `gesture` for a change that is an undo step apart from the session's other changes. */
  readonly write: (text: string, gesture?: Gesture) => void;
  /** The formula's format code, in the undo step of `gesture`: the code field's own. */
  readonly writeFormat: (code: string, gesture: Gesture) => void;
  /** Another change of the item of the open formula, in the undo step of `gesture`. */
  readonly rewrite: (update: (item: Item, property: string) => Item, gesture: Gesture) => void;
  readonly remove: () => void;
  readonly close: () => void;
}

export function useFormulaSession(inspected: InspectedItem | null, onEdit: OnEdit): FormulaSession {
  const [session, setSession] = useState<Session | null>(null);
  const binding =
    session === null || inspected === null
      ? undefined
      : itemFormula(inspected.item, session.property);

  // Another item, screen or selection, or an undo that took the formula away.
  if (session !== null) {
    if (inspected?.key !== session.key || (session.bound && binding === undefined)) {
      setSession(null);
    } else if (!session.bound && binding !== undefined) {
      setSession({ ...session, bound: true });
    }
  }

  const edit = useCallback(
    (update: (item: Item) => Item, gesture: Gesture) => {
      if (inspected === null) return;
      const { fileName, screenIndex, path, ids } = inspected.location;
      onEdit((current) => {
        const file = [current.main, ...current.widgets].find((one) => one.fileName === fileName);
        const items = file?.dashboard.Screens?.[screenIndex]?.Items ?? [];
        // The place may hold another item by the time the edit applies.
        if (itemAtPath(items, path)?.[ITEM_ID] !== ids.at(-1)) return current;
        return updateItem(current, fileName, screenIndex, path, update);
      }, gesture);
    },
    [inspected, onEdit],
  );

  const change = useCallback(
    (property: string, text: string | null, gesture: Gesture) => {
      edit(
        (item) =>
          text === null
            ? withoutItemFormula(item, property)
            : withItemFormula(item, property, text),
        gesture,
      );
    },
    [edit],
  );

  const property = session?.property ?? null;
  const writeFormat = useCallback(
    (code: string, gesture: Gesture) => {
      if (property !== null) edit((item) => withFormatString(item, property, code), gesture);
    },
    [property, edit],
  );

  const rewrite = useCallback(
    (update: (item: Item, property: string) => Item, gesture: Gesture) => {
      if (session === null || inspected === null) return;
      const { property, added } = session;
      const next = (item: Item) => rewrittenFormula(item, property, added, update);
      edit(next, gesture);
      setSession({
        ...session,
        bound: itemFormula(next(inspected.item), property) !== undefined,
      });
    },
    [session, inspected, edit],
  );

  const scaled = binding?.kind === 'ColorGradient';
  const open = useCallback(
    (property: string, position?: number) => {
      if (inspected === null) return;
      const reveal = position === undefined ? null : { position };
      if (session?.key === inspected.key && session.property === property) {
        if (reveal !== null) setSession({ ...session, reveal });
        return;
      }
      const gesture: Gesture = Symbol();
      const added = itemFormula(inspected.item, property) === undefined;
      // Nothing is written until something is typed: the setting keeps its fixed value.
      setSession({ key: inspected.key, property, gesture, added, bound: !added, reveal });
    },
    [inspected, session],
  );

  const toggle = useCallback(
    (property: string) => {
      if (session !== null && session.key === inspected?.key && session.property === property) {
        setSession(null);
      } else {
        open(property);
      }
    },
    [inspected, session, open],
  );

  const write = useCallback(
    (text: string, gesture?: Gesture) => {
      if (session === null) return;
      // A formula added and emptied again leaves nothing behind; a colour scale has more to lose.
      const empty = session.added && text === '' && !scaled;
      change(session.property, empty ? null : text, gesture ?? session.gesture);
      setSession({ ...session, bound: !empty });
    },
    [session, scaled, change],
  );

  const remove = useCallback(() => {
    if (session === null) return;
    change(session.property, null, session.gesture);
    setSession(null);
  }, [session, change]);

  const close = useCallback(() => {
    setSession(null);
  }, []);

  const reveal = session?.reveal ?? null;
  return { property, reveal, binding, open, toggle, write, writeFormat, rewrite, remove, close };
}
