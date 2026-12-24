// The saved form and its version: docs/decisions/0009-saving-in-the-browser.md.
import type { DashboardPackage } from '../model/dashboard';
import { readDashboardFolder, type PackageFile } from '../model/dashboard-files';
import { writeDashboardFolder } from '../model/export-package';
import { parseDashboardFiles } from '../model/parse-package';
import type { TestState } from './test-state';

const VERSION = 1;

export interface StoredDashboard {
  readonly version: typeof VERSION;
  readonly folderName: string;
  /** As export writes them, relative to the dashboard folder. */
  readonly files: readonly PackageFile[];
  readonly unexported: boolean;
  readonly testState: TestState;
}

export type RestoreResult =
  | {
      ok: true;
      dashboardPackage: DashboardPackage;
      warnings: string[];
      unexported: boolean;
      testState: TestState;
    }
  | { ok: false; error: string };

// Packages are never changed in place, so a change of test values alone writes no dashboard.
const written = new WeakMap<DashboardPackage, readonly PackageFile[]>();

function filesOf(dashboardPackage: DashboardPackage): readonly PackageFile[] {
  let files = written.get(dashboardPackage);
  if (files === undefined) {
    files = writeDashboardFolder(dashboardPackage).map(({ path, bytes }) => ({
      path,
      // IndexedDB copies the whole buffer behind a view, which may be all of the opened zip.
      bytes: bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice(),
    }));
    written.set(dashboardPackage, files);
  }
  return files;
}

export function toStored(
  dashboardPackage: DashboardPackage,
  unexported: boolean,
  testState: TestState,
): StoredDashboard {
  return {
    version: VERSION,
    folderName: dashboardPackage.folderName,
    files: filesOf(dashboardPackage),
    unexported,
    testState,
  };
}

/** Reads what `toStored` made, through import. */
export function fromStored(record: unknown): RestoreResult {
  if (isObject(record) && 'version' in record && record.version !== VERSION) {
    return fail('It was saved by a different version of the editor.');
  }
  if (!isStored(record)) return fail('The saved data is damaged.');
  const read = readDashboardFolder(
    record.files.map(({ path, bytes }) => ({ path: `${record.folderName}/${path}`, bytes })),
  );
  if (!read.ok) return fail(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) return fail(parsed.error.message);
  return {
    ok: true,
    dashboardPackage: parsed.dashboardPackage,
    warnings: [...read.warnings, ...parsed.warnings],
    unexported: record.unexported,
    testState: record.testState,
  };
}

function fail(error: string): RestoreResult {
  return { ok: false, error };
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function isStored(value: unknown): value is StoredDashboard {
  return (
    isObject(value) &&
    'version' in value &&
    value.version === VERSION &&
    'folderName' in value &&
    typeof value.folderName === 'string' &&
    'files' in value &&
    Array.isArray(value.files) &&
    value.files.every(isFile) &&
    'unexported' in value &&
    typeof value.unexported === 'boolean' &&
    'testState' in value &&
    isTestState(value.testState)
  );
}

function isFile(value: unknown): value is PackageFile {
  return (
    isObject(value) &&
    'path' in value &&
    typeof value.path === 'string' &&
    'bytes' in value &&
    value.bytes instanceof Uint8Array
  );
}

// What is inside the maps and the cars is covered by the version.
function isTestState(value: unknown): value is TestState {
  return (
    isObject(value) &&
    'setValues' in value &&
    value.setValues instanceof Map &&
    'setHardware' in value &&
    value.setHardware instanceof Map &&
    'field' in value &&
    Array.isArray(value.field) &&
    'gameState' in value &&
    (value.gameState === 'driving' || value.gameState === 'inPits' || value.gameState === 'idle')
  );
}
