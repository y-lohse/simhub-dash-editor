import type { PackageFile } from '../model/dashboard';
import { readDashboardFolder, readSimhubdash, type ReadResult } from '../model/dashboard-files';
import { parseDashboardFiles } from '../model/parse-package';
import type { PickedFile } from './dropped-files';
import { takeEditorFile, type LoadedDashboard } from './editor-file';

export type LoadResult = ({ ok: true } & LoadedDashboard) | { ok: false; error: string };

/**
 * Loads what the user opened: a single `.simhubdash` file, or the files of a dashboard folder.
 * Problems in the files come back as the error or warnings of the result.
 */
export async function loadPickedFiles(files: PickedFile[]): Promise<LoadResult> {
  const [only] = files;
  if (files.length === 1 && only !== undefined && isSimhubdash(only.path)) {
    return loadSimhubdash(await bytesOf(only.file));
  }
  return loadFolder(
    await Promise.all(files.map(async ({ path, file }) => ({ path, bytes: await bytesOf(file) }))),
  );
}

export function isSimhubdash(name: string): boolean {
  return name.toLowerCase().endsWith('.simhubdash');
}

export function loadSimhubdash(bytes: Uint8Array): LoadResult {
  return parse(readSimhubdash(bytes));
}

/** The paths may start with the folder itself. */
export function loadFolder(files: PackageFile[]): LoadResult {
  return parse(readDashboardFolder(files));
}

async function bytesOf(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

function parse(read: ReadResult): LoadResult {
  if (!read.ok) return { ok: false, error: read.error.message };
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) return { ok: false, error: parsed.error.message };
  const warnings = [...read.warnings, ...parsed.warnings];
  return { ok: true, ...takeEditorFile(parsed.dashboardPackage, warnings) };
}
