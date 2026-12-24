import type { ScreenChoice, ScreenProblem } from '../live/screen-choice';
import type { DashboardPackage, Screen } from '../model/dashboard';
import { indexOfScreen, screenIdentity } from '../model/screen-identity';

/** A screen of one of the open package's files. */
export interface ScreenRef {
  readonly fileName: string;
  readonly screenIndex: number;
}

/** What the app shows of the main file's automatic screen choice. */
export interface AutoChoice {
  /** The screen Auto shows, in the main file; null when it has no screens. */
  readonly screenIndex: number | null;
  readonly problems: readonly ScreenProblem[];
}

/** `shown` itself when `choice` would show the same; otherwise the new one. */
export function nextAutoChoice(shown: AutoChoice | null, choice: ScreenChoice): AutoChoice {
  if (
    shown !== null &&
    shown.screenIndex === choice.screenIndex &&
    shown.problems.length === choice.problems.length &&
    shown.problems.every((problem, i) => {
      const other = choice.problems[i];
      return (
        other !== undefined &&
        problem.file === other.file &&
        problem.screen === other.screen &&
        problem.property === other.property &&
        problem.reason === other.reason
      );
    })
  ) {
    return shown;
  }
  return { screenIndex: choice.screenIndex, problems: choice.problems };
}

export function sameScreen(a: ScreenRef | null, b: ScreenRef | null): boolean {
  return a?.fileName === b?.fileName && a?.screenIndex === b?.screenIndex;
}

/** A screen by its identity, with the place it was last seen at. */
export interface HeldScreen extends ScreenRef {
  readonly identity: string;
}

export function holdScreen(dashboardPackage: DashboardPackage, screen: ScreenRef): HeldScreen {
  const screens = screensOf(dashboardPackage, screen.fileName);
  return { ...screen, identity: screenIdentity(screens[screen.screenIndex], screen.screenIndex) };
}

/**
 * Where the held screen is in this version of the dashboard, `held` itself when it is still there.
 * One that is gone gives the screen now nearest its place.
 */
export function heldPlace(dashboardPackage: DashboardPackage, held: HeldScreen): HeldScreen {
  const screens = screensOf(dashboardPackage, held.fileName);
  const found = indexOfScreen(screens, held.identity);
  if (found === held.screenIndex) return held;
  const screenIndex =
    found >= 0 ? found : Math.max(Math.min(held.screenIndex, screens.length - 1), 0);
  const next = holdScreen(dashboardPackage, { fileName: held.fileName, screenIndex });
  return next.screenIndex === held.screenIndex && next.identity === held.identity ? held : next;
}

/** The place in `to` of the screen at `screen` in `from`; null when `to` does not have it. */
export function placeIn(
  to: DashboardPackage,
  from: DashboardPackage,
  { fileName, screenIndex }: ScreenRef,
): ScreenRef | null {
  const { identity } = holdScreen(from, { fileName, screenIndex });
  const found = indexOfScreen(screensOf(to, fileName), identity);
  return found < 0 ? null : { fileName, screenIndex: found };
}

function screensOf({ main, widgets }: DashboardPackage, fileName: string): Screen[] {
  const file = [main, ...widgets].find((candidate) => candidate.fileName === fileName);
  return file?.dashboard.Screens ?? [];
}
