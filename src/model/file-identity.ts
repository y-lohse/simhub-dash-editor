// Which file is which when it is renamed: docs/decisions/0026-managing-widgets.md.
import { FILE_IDENTITY, type DashboardFile, type DashboardPackage } from './dashboard';

let lastIdentity = 0;

/** A copy of the file that is another file. */
export function asNewFile(file: DashboardFile): DashboardFile {
  return { ...file, [FILE_IDENTITY]: ++lastIdentity };
}

/** As text; a file that did not come from import goes by its name. */
export function fileIdentity(file: DashboardFile): string {
  const identity = file[FILE_IDENTITY];
  return identity === undefined ? file.fileName.toLowerCase() : `#${String(identity)}`;
}

/** The file with that identity in this version of the dashboard, whatever its name is there. */
export function fileWithIdentity(
  { main, widgets }: DashboardPackage,
  identity: string,
): DashboardFile | undefined {
  return [main, ...widgets].find((file) => fileIdentity(file) === identity);
}
