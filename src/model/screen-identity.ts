// Which screen is which through every edit: docs/decisions/0007-editing-the-open-dashboard.md.
import { SCREEN_IDENTITY, type Screen } from './dashboard';

let lastIdentity = 0;

/** A copy of the screen that is another screen; its items are left as they are. */
export function asNewScreen(screen: Screen): Screen {
  return { ...screen, [SCREEN_IDENTITY]: ++lastIdentity };
}

/** The screen at `index`, as text; a screen that did not come from import goes by its place. */
export function screenIdentity(screen: Screen | undefined, index: number): string {
  const identity = screen?.[SCREEN_IDENTITY];
  return identity === undefined ? String(index) : `#${String(identity)}`;
}

/** Where the screen with that identity is; -1 when it is not among `screens`. */
export function indexOfScreen(screens: readonly Screen[], identity: string): number {
  return screens.findIndex((screen, index) => screenIdentity(screen, index) === identity);
}
