import type { ScreenChoice, ScreenProblem } from '../live/screen-choice';
import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { fileIdentity, fileWithIdentity } from '../model/file-identity';
import { indexOfScreen, screenIdentity } from '../model/screen-identity';

/** A screen of one of the open package's files. */
export interface ScreenRef {
  readonly fileName: string;
  readonly screenIndex: number;
}

/** What the app shows of the main file's automatic screen choice. */
export interface AutoChoice {
  /** The screen SimHub would show of the main file; null when it has no screens. */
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
  /** The file, whatever its name, as `fileIdentity` gives it. */
  readonly file: string;
}

export function holdScreen(dashboardPackage: DashboardPackage, screen: ScreenRef): HeldScreen {
  const file = fileNamed(dashboardPackage, screen.fileName);
  const found = file?.dashboard.Screens?.[screen.screenIndex];
  return {
    fileName: screen.fileName,
    screenIndex: screen.screenIndex,
    identity: screenIdentity(found, screen.screenIndex),
    file: file === undefined ? '' : fileIdentity(file),
  };
}

/**
 * Where the held screen is in this version of the dashboard, `held` itself when it is still there.
 * One that is gone gives the screen now nearest its place. It follows its file when that is renamed.
 */
export function heldPlace(dashboardPackage: DashboardPackage, held: HeldScreen): HeldScreen {
  const file = fileWithIdentity(dashboardPackage, held.file);
  const fileName = file?.fileName ?? held.fileName;
  const screens = file?.dashboard.Screens ?? [];
  const found = indexOfScreen(screens, held.identity);
  const screenIndex =
    found >= 0 ? found : Math.max(Math.min(held.screenIndex, screens.length - 1), 0);
  const next = holdScreen(dashboardPackage, { fileName, screenIndex });
  return next.fileName === held.fileName &&
    next.screenIndex === held.screenIndex &&
    next.identity === held.identity
    ? held
    : next;
}

/** The place in `to` of the screen at `screen` in `from`; null when `to` does not have it. */
export function placeIn(
  to: DashboardPackage,
  from: DashboardPackage,
  screen: ScreenRef,
): ScreenRef | null {
  const held = holdScreen(from, screen);
  const file = fileWithIdentity(to, held.file);
  if (file === undefined) return null;
  const found = indexOfScreen(file.dashboard.Screens ?? [], held.identity);
  return found < 0 ? null : { fileName: file.fileName, screenIndex: found };
}

function fileNamed(
  { main, widgets }: DashboardPackage,
  fileName: string,
): DashboardFile | undefined {
  return [main, ...widgets].find((candidate) => candidate.fileName === fileName);
}
