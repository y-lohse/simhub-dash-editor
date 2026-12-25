import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { DashboardPackage, Item, Screen } from '../model/dashboard';
import type { Size } from '../model/geometry';
import { itemOutlines, type OutlineAssets } from '../renderer/item-outlines';
import { arrange, withShifts, type Arrangement, type Arranging } from './align-items';
import { arrangeShortcut } from './arrange-shortcuts';
import type { ScreenRef } from './shown-screen';
import { isTextField } from './text-field';
import { useKeyDown } from './use-key-down';
import { usePointerHeld } from './use-pointer-held';
import type { OnEdit } from './use-setting-edit';

/** Why each button cannot do its work; null for one that can. */
export type ArrangeRefusals = Readonly<Record<Arrangement, string | null>>;

interface Options {
  dashboardPackage: DashboardPackage;
  screen: ScreenRef;
  /** The shown screen's items as written. */
  items: readonly Item[];
  /** What the canvas draws; null while it draws nothing. */
  drawing: { readonly screen: Screen; readonly assets: OutlineAssets } | null;
  base: Size | null;
  /** Whether `drawing` is of this version of the dashboard. */
  current: boolean;
  paths: readonly string[];
  live: boolean;
  preview: boolean;
  /** Whether items are being dragged in the list. */
  dragging: boolean;
  onEdit: OnEdit;
}

export interface Arrange {
  /** Null without a selection to arrange. */
  readonly refusals: ArrangeRefusals | null;
  readonly run: (arrangement: Arrangement) => void;
}

/** Aligning and distributing the selected items, by the buttons and by keyboard. */
export function useArrange(options: Options): Arrange {
  const { items, drawing, paths, live, preview } = options;
  const screen = drawing?.screen;
  const assets = drawing?.assets;
  const selected = paths.length > 0;
  // `base` is a new object at every render.
  const width = options.base?.width;
  const height = options.base?.height;
  const base = useMemo<Size | null>(
    () => (width === undefined || height === undefined ? null : { width, height }),
    [width, height],
  );
  const outlines = useMemo(
    () =>
      !selected || base === null || screen === undefined || assets === undefined
        ? null
        : itemOutlines(base, screen, assets),
    [selected, base, screen, assets],
  );
  const arranging = useMemo<Arranging | null>(
    () =>
      outlines === null || base === null || screen === undefined
        ? null
        : { items, drawn: screen.Items ?? [], outlines, base, paths, live },
    [items, screen, outlines, base, paths, live],
  );
  // The app renders up to 60 times a second.
  const refusals = useMemo(() => {
    if (arranging === null) return null;
    const refusalOf = (arrangement: Arrangement) => {
      const result = arrange(arranging, arrangement);
      return 'refusal' in result ? result.refusal : null;
    };
    return {
      left: refusalOf('left'),
      centre: refusalOf('centre'),
      right: refusalOf('right'),
      top: refusalOf('top'),
      middle: refusalOf('middle'),
      bottom: refusalOf('bottom'),
      horizontally: refusalOf('horizontally'),
      vertically: refusalOf('vertically'),
    };
  }, [arranging]);

  // The buttons are memoised, so `run` stays the same function.
  const latest = useRef({ options, arranging });
  useLayoutEffect(() => {
    latest.current = { options, arranging };
  });
  const run = useCallback((arrangement: Arrangement) => {
    const { options, arranging } = latest.current;
    const { dashboardPackage, onEdit } = options;
    // Outlines of another version would move items by the wrong distance.
    if (arranging === null || !options.current) return;
    const result = arrange(arranging, arrangement);
    if (!('moves' in result) || result.moves.length === 0) return;
    const after = withShifts(dashboardPackage, options.screen, arranging, result.moves);
    // Worked out once, as React may apply an edit twice.
    onEdit((now) => (now === dashboardPackage ? after : now));
  }, []);

  const pressed = usePointerHeld();
  useKeyDown(
    (event) => {
      const arrangement = arrangeShortcut(event);
      if (arrangement === null || preview || !selected || isTextField(event.target)) return;
      if (document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
      // Also when nothing moves: Chrome on Windows would go to the address bar for Alt + D.
      event.preventDefault();
      if (!event.repeat && !options.dragging && !pressed.current) run(arrangement);
    },
    { capture: true },
  );

  return { refusals, run };
}
