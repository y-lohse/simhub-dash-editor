// Which screen is picked by hand, or shown in static mode, as screens are added, removed and moved.
import { useEffect, useRef, useState } from 'react';
import type { DashboardPackage } from '../model/dashboard';
import { heldPlace, holdScreen, type HeldScreen, type ScreenRef } from './shown-screen';

export interface ScreenPick {
  readonly held: HeldScreen;
  /** Whether the screen the automatic choice gives is shown instead. */
  readonly auto: boolean;
}

/** What an action on the screens shows, before and after it, for undo and redo to bring back. */
interface Step {
  readonly before: DashboardPackage;
  readonly shownBefore: ScreenPick;
  readonly shownAfter: ScreenPick;
}

export function useScreenPick(dashboardPackage: DashboardPackage) {
  const [pick, setPick] = useState<ScreenPick>(() => ({
    held: holdScreen(dashboardPackage, {
      fileName: dashboardPackage.main.fileName,
      screenIndex: 0,
    }),
    auto: true,
  }));
  const held = heldPlace(dashboardPackage, pick.held);
  if (held !== pick.held) setPick({ ...pick, held });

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

  return {
    selected: held,
    auto: pick.auto,
    setSelected: (screen: ScreenRef) => {
      setPick((current) => ({ ...current, held: holdScreen(dashboardPackage, screen) }));
    },
    setAuto: (auto: boolean) => {
      setPick((current) => ({ ...current, auto }));
    },
    /** Shows `shown` with the edit that makes `after` of the dashboard. */
    showAfter: (after: DashboardPackage, screen: ScreenRef, auto: boolean) => {
      const next = { held: holdScreen(after, screen), auto };
      steps.set(after, { before: dashboardPackage, shownBefore: pick, shownAfter: next });
      setPick(next);
    },
  };
}
