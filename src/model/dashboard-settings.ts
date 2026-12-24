// What belongs to a whole dashboard file, and where SimHub keeps each value: docs/format/package.md,
// "Dashboard settings".
import type { DashboardFile, DashboardMetadata, DashboardPackage } from './dashboard';
import { updateFile } from './edit-dashboard';

export interface DashboardSettings {
  /** The dashboard's name; renaming changes no folder or file name. */
  Title: string;
  Author: string;
  Description: string;
  Width: number;
  Height: number;
  BackgroundColor: string;
}

export type DashboardSettingKey = keyof DashboardSettings;

type TextKey = 'Title' | 'Author' | 'Description';

/** The file's value; null when it has none. */
export function dashboardSetting(file: DashboardFile, key: TextKey | 'BackgroundColor'): string;
export function dashboardSetting(file: DashboardFile, key: 'Width' | 'Height'): number | null;
export function dashboardSetting(
  { dashboard, metadata }: DashboardFile,
  key: DashboardSettingKey,
): string | number | null {
  switch (key) {
    case 'Width':
      return dashboard.BaseWidth ?? null;
    case 'Height':
      return dashboard.BaseHeight ?? null;
    case 'BackgroundColor':
      return dashboard.BackgroundColor ?? '';
    case 'Title':
    case 'Author':
    case 'Description':
      return metadata?.[key] ?? dashboard.Metadata?.[key] ?? '';
  }
}

/**
 * The package with one setting of the file `fileName` changed, in the `.djson` and, for what SimHub
 * keeps there too, in its metadata. The package itself when nothing changes.
 */
export function setDashboardSetting<K extends DashboardSettingKey>(
  dashboardPackage: DashboardPackage,
  fileName: string,
  key: K,
  value: DashboardSettings[K],
): DashboardPackage {
  const setting: DashboardSettingKey = key;
  return updateFile(dashboardPackage, fileName, (file) => withSetting(file, setting, value));
}

function withSetting(
  file: DashboardFile,
  key: DashboardSettingKey,
  value: string | number,
): DashboardFile {
  const { dashboard } = file;
  if (key === 'BackgroundColor') {
    if (typeof value !== 'string' || dashboard.BackgroundColor === value) return file;
    return { ...file, dashboard: { ...dashboard, BackgroundColor: value } };
  }
  const change: DashboardMetadata =
    key === 'Width'
      ? { Width: Number(value) }
      : key === 'Height'
        ? { Height: Number(value) }
        : // SimHub writes an empty text as null.
          { [key]: value === '' ? null : String(value) };
  let next = dashboard;
  if (key === 'Width' && dashboard.BaseWidth !== value) {
    next = { ...next, BaseWidth: Number(value) };
  } else if (key === 'Height' && dashboard.BaseHeight !== value) {
    next = { ...next, BaseHeight: Number(value) };
  }
  const embedded = withMetadata(dashboard.Metadata ?? {}, key, change);
  if (embedded !== (dashboard.Metadata ?? embedded)) next = { ...next, Metadata: embedded };
  // A file without metadata gets one only to hold something.
  else if (dashboard.Metadata === undefined && Object.keys(embedded).length > 0) {
    next = { ...next, Metadata: embedded };
  }
  const metadata = file.metadata === null ? null : withMetadata(file.metadata, key, change);
  return next === dashboard && metadata === file.metadata
    ? file
    : { ...file, dashboard: next, metadata };
}

/** `metadata` itself when it already says so; no key is added only to say that there is nothing. */
function withMetadata(
  metadata: DashboardMetadata,
  key: Exclude<DashboardSettingKey, 'BackgroundColor'>,
  change: DashboardMetadata,
): DashboardMetadata {
  const value = change[key];
  if (metadata[key] === value || (value === null && metadata[key] === undefined)) return metadata;
  return { ...metadata, ...change };
}
