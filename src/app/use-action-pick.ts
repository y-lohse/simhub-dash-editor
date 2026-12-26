import { useState } from 'react';
import { setActions, type ButtonAction } from '../model/button-item';
import type { Item } from '../model/dashboard';

export interface ActionPick {
  /** Null when the buttons' actions differ. */
  readonly choice: ButtonAction | null;
  readonly onPick: (choice: ButtonAction) => void;
}

/**
 * The action chosen for the selected buttons, `key` telling the selection, which their keys do not
 * say before a name is typed.
 */
export function useActionPick(key: string | null, items: readonly Item[]): ActionPick {
  const [picked, setPicked] = useState<{ key: string; choice: ButtonAction } | null>(null);
  const actions = items.map((item) => (item.kind === 'ButtonItem' ? setActions(item.props) : []));
  const firsts = new Set(actions.map(([first]) => first ?? 'none'));
  const [common = 'none'] = firsts;
  const holds =
    picked !== null &&
    picked.key === key &&
    actions.every((own) => own.length === 0 || own.some((action) => action === picked.choice));
  // What is chosen stays chosen when its name is emptied, so what the file has is picked too.
  if (key !== null && !holds && firsts.size === 1 && common !== 'none') {
    setPicked({ key, choice: common });
  }
  return {
    choice: holds ? picked.choice : firsts.size > 1 ? null : common,
    onPick: (choice) => {
      if (key !== null) setPicked({ key, choice });
    },
  };
}
