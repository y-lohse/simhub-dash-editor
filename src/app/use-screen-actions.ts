// Adding, duplicating, deleting and reordering screens from the screen list.
import { useState } from 'react';
import type { DashboardPackage } from '../model/dashboard';
import {
  addScreen,
  deleteScreen,
  duplicateScreen,
  moveScreen,
  type ScreensChanged,
} from '../model/edit-screens';
import { copyGuides } from './guides';
import type { Gesture } from './history';
import type { GuideEdit } from './open-document';
import { screenLabel } from './ScreenList';
import { holdScreen, sameScreen, type ScreenRef } from './shown-screen';
import type { useScreenPick } from './use-screen-pick';
import type { OnEdit } from './use-setting-edit';

export interface ScreenActions {
  readonly add: (fileName: string) => void;
  readonly duplicate: (screen: ScreenRef) => void;
  readonly remove: (screen: ScreenRef) => void;
  readonly move: (screen: ScreenRef, to: number) => void;
  /** What the last action could not do as asked. */
  readonly notice: string | null;
  readonly dismiss: () => void;
}

interface Options {
  dashboardPackage: DashboardPackage;
  shown: ScreenRef;
  pick: ReturnType<typeof useScreenPick>;
  onEdit: OnEdit;
  onEditGuides: (edit: GuideEdit, gesture?: Gesture) => void;
}

export function useScreenActions({
  dashboardPackage,
  shown,
  pick,
  onEdit,
  onEditGuides,
}: Options): ScreenActions {
  // Shown until the next action, edit or undo.
  const [notice, setNotice] = useState<{ version: DashboardPackage; text: string } | null>(null);

  const apply = (change: ScreensChanged, gesture?: Gesture) => {
    const after = change.dashboardPackage;
    // Worked out once, as React may apply an edit twice and both must give the same ids.
    onEdit((current) => (current === dashboardPackage ? after : current), gesture);
    const text = formulaNotice(change);
    setNotice(text === null ? null : { version: after, text });
  };
  const show = (change: ScreensChanged, fileName: string, gesture?: Gesture) => {
    const screen = { fileName, screenIndex: change.screenIndex };
    pick.showAfter(change.dashboardPackage, screen, shown, false);
    apply(change, gesture);
  };

  return {
    add: (fileName) => {
      show(addScreen(dashboardPackage, fileName, crypto.randomUUID()), fileName);
    },
    duplicate: ({ fileName, screenIndex }) => {
      const change = duplicateScreen(dashboardPackage, fileName, screenIndex, crypto.randomUUID());
      const step = Symbol();
      show(change, fileName, step);
      const from = { fileName, screenIndex };
      const to = { fileName, screenIndex: change.screenIndex };
      const pair = [
        holdScreen(dashboardPackage, from).identity,
        holdScreen(change.dashboardPackage, to).identity,
      ] as const;
      onEditGuides(copyGuides([pair]), step);
    },
    remove: (screen) => {
      const { fileName, screenIndex } = screen;
      const change = deleteScreen(dashboardPackage, fileName, screenIndex);
      if (sameScreen(screen, shown)) {
        const neighbour = { fileName, screenIndex: change.screenIndex };
        pick.showAfter(change.dashboardPackage, neighbour, shown, pick.pick.follows);
      }
      apply(change);
    },
    move: ({ fileName, screenIndex }, to) => {
      const change = moveScreen(dashboardPackage, fileName, screenIndex, to);
      if (change.dashboardPackage !== dashboardPackage) apply(change);
    },
    notice: notice?.version === dashboardPackage ? notice.text : null,
    dismiss: () => {
      setNotice(null);
    },
  };
}

/** The widgets whose formula gives a screen number that may now name another screen. */
function formulaNotice({ dashboardPackage, byFormula }: ScreensChanged): string | null {
  if (byFormula.length === 0) return null;
  const { main, widgets } = dashboardPackage;
  const names = byFormula.map(({ name, fileName, screenIndex }) => {
    const file = [main, ...widgets].find((candidate) => candidate.fileName === fileName);
    const screen = screenLabel(file?.dashboard.Screens?.[screenIndex]?.Name, screenIndex);
    return `“${name === '' ? 'unnamed widget' : name}” (${fileName}, ${screen})`;
  });
  return `A formula gives the screen number of ${names.join(', ')}, so it could not follow the screens. Check the formula.`;
}
