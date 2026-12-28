// Whether the screen SimHub would show changed by itself:
// docs/decisions/0041-live-mode-follows-the-game.md.
import type { DashboardPackage } from '../model/dashboard';

/** The screen SimHub would show on a canvas, by identity. */
export interface GameScreen {
  /** The dashboard, or one opened copy of a widget. */
  readonly canvas: string;
  readonly screen: string;
}

export interface Watched {
  readonly canvas: string;
  /** The screen as last computed, and from which version of the dashboard. */
  readonly seen: string;
  readonly version: DashboardPackage;
  /** The screen a change is measured from, which stays while the change is held back. */
  readonly base: string;
}

export function watchGame(
  watched: Watched | null,
  { canvas, screen, version }: GameScreen & { readonly version: DashboardPackage },
  /** `static` forgets changes; a drag or typing holds them back. */
  hold: 'drag' | 'typing' | 'static' | null,
): { watched: Watched; changed: boolean } {
  const next = { canvas, seen: screen, version, base: screen };
  if (watched?.canvas !== canvas || hold === 'static') return { watched: next, changed: false };
  // An edit is not the game. A drag makes one with every move and none of them chooses screens.
  const edited = hold !== 'drag' && version !== watched.version && screen !== watched.seen;
  const base = edited ? screen : watched.base;
  if (hold !== null) return { watched: { ...next, base }, changed: false };
  return { watched: next, changed: screen !== base };
}
