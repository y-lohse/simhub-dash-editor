// What a new dashboard holds, key by key: docs/format/package.md, "A new dashboard".
import { strToU8 } from 'fflate';
import type { DashboardPackage, JsonObject, JsonValue, Screen } from './dashboard';
import { readDashboardFolder } from './dashboard-files';
import { serializeMetadata } from './export-djson';
import { parseDashboardFiles } from './parse-package';

export const MAX_DASHBOARD_SIZE = 8192;
// The whole path of a sidecar, which holds the name twice, has to stay within Windows' 260.
const MAX_NAME_LENGTH = 80;

/** Why `name` cannot name a dashboard and its folder on Windows; null when it can. */
export function dashboardNameProblem(name: string): string | null {
  if (name.trim() === '') return 'Enter a name.';
  if (/[<>:"/\\|?*]|\p{Cc}/u.test(name)) {
    return 'A name cannot contain < > : " / \\ | ? * or control characters.';
  }
  if (/[. ]$/.test(name)) return 'A name cannot end with a dot or a space.';
  // Windows also takes "nul.txt" and "nul .txt" for the device.
  const stem = (name.split('.')[0] ?? '').trimEnd();
  if (/^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[1-9¹²³])$/i.test(stem)) {
    return `Windows keeps the name "${stem}" for itself.`;
  }
  // A hidden file, which the editor neither reads nor writes in the user's folder.
  if (name.startsWith('.')) return 'A name cannot start with a dot.';
  if (name.length > MAX_NAME_LENGTH) {
    return `A name can have at most ${String(MAX_NAME_LENGTH)} characters.`;
  }
  return null;
}

/** The width or height typed as `text`; null when it is not one a dashboard can have. */
export function parseDashboardSize(text: string): number | null {
  if (!/^\s*\d+\s*$/.test(text)) return null;
  const size = Number(text);
  return size >= 1 && size <= MAX_DASHBOARD_SIZE ? size : null;
}

export const DASHBOARD_SIZE_RULE = `A whole number from 1 to ${String(MAX_DASHBOARD_SIZE)}`;

export interface NewDashboard {
  name: string;
  width: number;
  height: number;
  /** New GUIDs. */
  dashboardId: string;
  screenId: string;
}

/**
 * A dashboard with one empty screen, read like an opened one. The name and size must have passed
 * `dashboardNameProblem` and `parseDashboardSize`.
 */
export function newDashboard(options: NewDashboard): DashboardPackage {
  const { name } = options;
  const metadata = newMetadata(name, options);
  const read = readDashboardFolder([
    {
      path: `${name}/${name}.djson`,
      bytes: strToU8(JSON.stringify(newDjson(options, metadata))),
    },
    { path: `${name}/${name}.djson.metadata`, bytes: strToU8(serializeMetadata(metadata)) },
  ]);
  if (!read.ok) throw new Error(`Invariant: ${read.error.message}`);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(`Invariant: ${parsed.error.message}`);
  const warnings = [...read.warnings, ...parsed.warnings];
  if (warnings.length > 0) throw new Error(`Invariant: ${warnings.join(' ')}`);
  return parsed.dashboardPackage;
}

// The sidecar's form; the copy inside the .djson leaves out the nulls.
export function newMetadata(
  name: string,
  { width, height }: { width: number; height: number },
): JsonObject {
  return {
    SettingsBuilder: { Settings: [], IsEditMode: false, Prefix: null },
    ScreenCount: 1,
    InGameScreensIndexs: [0],
    IdleScreensIndexs: [0],
    MainPreviewIndex: 0,
    IsOverlay: false,
    OverlaySizeWarning: false,
    MetadataVersion: 2,
    EnableOnDashboardMessaging: true,
    PitScreensIndexs: [0],
    PreferredTouchMode: 0,
    SimHubVersion: '9.13.3',
    Category: null,
    Title: name,
    Description: null,
    Author: null,
    Width: width,
    Height: height,
    DashboardVersion: '',
  };
}

function newDjson(options: NewDashboard, metadata: JsonObject): JsonObject {
  const { width, height, dashboardId, screenId } = options;
  return {
    DashboardDebugManager: {},
    Version: 2,
    Id: dashboardId,
    BaseHeight: height,
    BaseWidth: width,
    BackgroundColor: '#FF000000',
    Screens: [newScreen('Main', screenId)],
    SnapToGrid: false,
    HideLabels: false,
    ShowForeground: true,
    ForegroundOpacity: 100,
    ShowBackground: true,
    BackgroundOpacity: 100,
    ShowBoundingRectangles: false,
    GridSize: 10,
    Images: [],
    Metadata: withoutNulls(metadata),
    ShowOnScreenControls: true,
    IsOverlay: false,
    EnableClickThroughOverlay: true,
    EnableOnDashboardMessaging: true,
    UseStrictJSIsolation: true,
    UseStrictJSIsolationWarning: false,
  };
}

/** The screen Dash Studio writes for a new one, shown in every game state. */
export function newScreen(name: string, screenId: string) {
  return {
    RenderingSkip: 0,
    Name: name,
    InGameScreen: true,
    IdleScreen: true,
    PitScreen: true,
    ScreenId: screenId,
    AllowOverlays: true,
    IsForegroundLayer: false,
    IsOverlayLayer: false,
    OverlayTriggerExpression: { Expression: '' },
    ScreenEnabledExpression: { Expression: '' },
    OverlayMaxDuration: 0,
    OverlayMinDuration: 0,
    IsBackgroundLayer: false,
    // Transparent, so that the dashboard's background colour is the one seen.
    BackgroundColor: '#00FFFFFF',
    Items: [],
    MinimumRefreshIntervalMS: 0,
  } satisfies Screen;
}

function withoutNulls(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(withoutNulls);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, child]) => child !== null)
      .map(([key, child]) => [key, withoutNulls(child)]),
  );
}
