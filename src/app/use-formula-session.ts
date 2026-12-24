import { useCallback, useState } from 'react';
import { itemAtPath } from '../model/containers';
import { ITEM_ID, type Binding } from '../model/dashboard';
import { updateItem } from '../model/edit-dashboard';
import { formulaBinding, withFormula, withoutFormula } from '../model/edit-formula';
import { SETTINGS } from './setting-table';
import { startingFormula } from './formula-target';
import type { Gesture } from './history';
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
}

export interface FormulaSession {
  /** The property whose formula is open, null when the editor is closed. */
  readonly property: string | null;
  readonly binding: Binding | undefined;
  /** Opens the formula of a property of the inspected item; a setting without one gets one. */
  readonly open: (property: string) => void;
  readonly write: (text: string) => void;
  readonly remove: () => void;
  readonly close: () => void;
}

export function useFormulaSession(inspected: InspectedItem | null, onEdit: OnEdit): FormulaSession {
  const [session, setSession] = useState<Session | null>(null);
  const binding =
    session === null || inspected === null
      ? undefined
      : formulaBinding(inspected.item, session.property);

  // Another item, screen or selection, or an undo that took the formula away.
  if (session !== null) {
    if (inspected?.key !== session.key || (session.bound && binding === undefined)) {
      setSession(null);
    } else if (!session.bound && binding !== undefined) {
      setSession({ ...session, bound: true });
    }
  }

  const change = useCallback(
    (property: string, text: string | null, gesture: Gesture) => {
      if (inspected === null) return;
      const { fileName, screenIndex, path, ids } = inspected.location;
      onEdit((current) => {
        const file = [current.main, ...current.widgets].find((one) => one.fileName === fileName);
        const items = file?.dashboard.Screens?.[screenIndex]?.Items ?? [];
        // The place may hold another item by the time the edit applies.
        if (itemAtPath(items, path)?.[ITEM_ID] !== ids.at(-1)) return current;
        return updateItem(current, fileName, screenIndex, path, (item) =>
          text === null ? withoutFormula(item, property) : withFormula(item, property, text),
        );
      }, gesture);
    },
    [inspected, onEdit],
  );

  const open = useCallback(
    (property: string) => {
      if (inspected === null) return;
      if (session?.key === inspected.key && session.property === property) return;
      const gesture: Gesture = Symbol();
      const added = formulaBinding(inspected.item, property) === undefined;
      const setting = SETTINGS.find((one) => one.key === property);
      const start =
        added && setting !== undefined ? startingFormula(inspected.item, setting.key) : '';
      if (start !== '') change(property, start, gesture);
      setSession({ key: inspected.key, property, gesture, added, bound: !added || start !== '' });
    },
    [inspected, session, change],
  );

  const write = useCallback(
    (text: string) => {
      if (session === null) return;
      // A formula added and emptied again leaves nothing behind.
      const empty = session.added && text === '';
      change(session.property, empty ? null : text, session.gesture);
      setSession({ ...session, bound: !empty });
    },
    [session, change],
  );

  const remove = useCallback(() => {
    if (session === null) return;
    change(session.property, null, session.gesture);
    setSession(null);
  }, [session, change]);

  const close = useCallback(() => {
    setSession(null);
  }, []);

  return { property: session?.property ?? null, binding, open, write, remove, close };
}
