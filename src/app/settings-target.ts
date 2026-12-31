// Whose settings the Properties tab shows for a row of the screen list:
// docs/decisions/0042-list-of-screens.md.
import type { DashboardFile, DashboardPackage } from '../model/dashboard';

export interface SettingsTarget {
  readonly file: DashboardFile;
  /** Whether the file's own settings are shown: the dashboard's or the widget's. */
  readonly showsFile: boolean;
  /** The screen whose settings are shown, or null for the file. */
  readonly screenIndex: number | null;
}

export function isOneScreenWidget({ main }: DashboardPackage, file: DashboardFile): boolean {
  return file !== main && file.dashboard.Screens?.length === 1;
}

/** `screenIndex` is null for the file itself, as is one the file does not have. */
export function settingsTarget(file: DashboardFile, screenIndex: number | null): SettingsTarget {
  return screenIndex === null || file.dashboard.Screens?.[screenIndex] === undefined
    ? { file, showsFile: true, screenIndex: null }
    : { file, showsFile: false, screenIndex };
}

export function sameTarget(a: SettingsTarget | null, b: SettingsTarget | null): boolean {
  return a?.file === b?.file && a?.screenIndex === b?.screenIndex;
}
