// Which screen is picked by hand, opened through a widget or shown in static mode, as screens and
// items are added, removed and moved.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DashboardPackage, WidgetItem } from '../model/dashboard';
import {
  backTo,
  followed,
  keptPick,
  openItem,
  pickScreen,
  stayOn,
  type Followed,
  type ScreenPick,
} from './opened-widgets';
import { holdScreen, type ScreenRef } from './shown-screen';

/** What an action on the screens shows, before and after it, for undo and redo to bring back. */
interface Step {
  readonly before: DashboardPackage;
  readonly shownBefore: ScreenPick;
  readonly shownAfter: ScreenPick;
}

export function useScreenPick(dashboardPackage: DashboardPackage) {
  const [stored, setPick] = useState<ScreenPick>(() => ({
    held: holdScreen(dashboardPackage, {
      fileName: dashboardPackage.main.fileName,
      screenIndex: 0,
    }),
    follows: true,
    above: [],
  }));
  const pick = keptPick(dashboardPackage, stored);
  if (pick !== stored) setPick(pick);

  const [steps] = useState(() => new WeakMap<DashboardPackage, Step>());
  // Undo and redo put earlier versions back, the same objects.
  const previous = useRef(dashboardPackage);
  useEffect(() => {
    const from = previous.current;
    previous.current = dashboardPackage;
    if (from === dashboardPackage) return;
    const undone = steps.get(from);
    const redone = steps.get(dashboardPackage);
    if (undone?.before === dashboardPackage) setPick(undone.shownBefore);
    else if (redone?.before === from) setPick(redone.shownAfter);
  }, [dashboardPackage, steps]);

  const follow = useCallback(() => {
    setPick(followed);
  }, []);
  const stay = useCallback((of: DashboardPackage, shown: ScreenRef) => {
    setPick((current) => stayOn(current, holdScreen(of, shown)));
  }, []);

  return {
    pick,
    /** Shows `screen`, chosen by hand while `from` is shown. */
    show: (screen: ScreenRef, from: ScreenRef) => {
      setPick(pickScreen(dashboardPackage, pick, from, screen));
    },
    /** Remembers the screen the canvas shows, for when it does not follow by itself. */
    hold: (shown: ScreenRef) => {
      if (shown.fileName !== pick.held.fileName) return;
      setPick((current) => ({ ...current, held: holdScreen(dashboardPackage, shown) }));
    },
    follow,
    /** Keeps the canvas on `shown`, which it may have been following the game to. */
    stay,
    /** Opens a widget item of the canvas showing `from`, which shows its screen `screenIndex`. */
    open: (item: WidgetItem, screenIndex: number, from: ScreenRef) => {
      setPick(openItem(dashboardPackage, pick, from, item, screenIndex) ?? pick);
    },
    /** Goes back to the canvas `pick.above[level]`. */
    back: (level: number, shows: Followed) => {
      setPick(backTo(pick, level, shows));
    },
    /** Leaves the canvases that the edit making `after` takes away; undo opens them again. */
    leaveFor: (after: DashboardPackage) => {
      const next = keptPick(after, pick);
      if (next === pick) return;
      steps.set(after, { before: dashboardPackage, shownBefore: pick, shownAfter: next });
      setPick(next);
    },
    /** Shows `screen`, chosen while `from` is shown, with the edit that makes `after`. */
    showAfter: (after: DashboardPackage, screen: ScreenRef, from: ScreenRef, follows: boolean) => {
      const next = { ...pickScreen(after, pick, from, screen), follows };
      steps.set(after, { before: dashboardPackage, shownBefore: pick, shownAfter: next });
      setPick(next);
    },
  };
}
