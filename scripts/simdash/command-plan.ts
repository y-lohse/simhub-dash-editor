import { basename } from 'node:path';
import { unzipSync, zipSync } from 'fflate';
import { digest } from '../../src/app/digest';
import { withEditorFile, type LoadedDashboard } from '../../src/app/editor-file';
import { folderOutputs, saveOrder, unsavedChanges } from '../../src/app/known-files';
import { writtenDashboard } from '../../src/app/stored-dashboard';
import { isDashboardFile, isLeftAlone, type PackageFile } from '../../src/model/dashboard-files';
import { zipDashboardFolder } from '../../src/model/export-package';
import { fileIdentity, fileWithIdentity } from '../../src/model/file-identity';
import type { Snapshot } from './command-snapshot';

export interface Change {
  path: string;
  renamedFrom?: string;
  before: Uint8Array | undefined;
  after: Uint8Array | undefined;
}

function written({ dashboardPackage, guides, keptData }: LoadedDashboard) {
  return writtenDashboard(withEditorFile(dashboardPackage, guides, keptData));
}

function checkNames(paths: string[]) {
  const names = new Map<string, string>();
  const files = new Set<string>();
  for (const path of paths) {
    let prefix = '';
    const directory = path.endsWith('/');
    const full = directory ? path.slice(0, -1) : path;
    for (const part of full.split('/')) {
      if (
        !part ||
        /[<>:"\\|?*]|[. ]$|\p{Cc}/u.test(part) ||
        /^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(
          part.split('.')[0]?.trimEnd() ?? '',
        )
      )
        throw new Error(`Unsafe path: ${path}`);
      prefix = prefix ? `${prefix}/${part}` : part;
      const key = prefix.normalize().toLowerCase();
      const other = names.get(key);
      if ((other !== undefined && (other !== prefix || prefix === path)) || files.has(key))
        throw new Error(`Conflicting paths: ${other ?? prefix} and ${path}`);
      names.set(key, prefix);
      if (prefix === path) files.add(key);
    }
  }
}

// Keep the spelling, separators and bytes even of entries omitted by import.
function members(bytes: Uint8Array, { dashboardPackage: { folderName, main } }: LoadedDashboard) {
  const names: string[] = [];
  const entries = unzipSync(bytes, {
    filter: ({ name }) => {
      names.push(name);
      return true;
    },
  });
  const normalized = names.map((name) => name.replaceAll('\\', '/'));
  checkNames(normalized);
  if (names.length !== Object.keys(entries).length) throw new Error('Ambiguous archive entries.');
  const prefix = normalized.includes(main.fileName) ? '' : `${folderName}/`;
  const index = normalized.indexOf(prefix + main.fileName);
  const mainName = names[index];
  if (mainName === undefined) throw new Error('Cannot locate the dashboard in the archive.');
  const root = mainName.slice(0, prefix.length);
  const keys = new Map<string, string>();
  const files: PackageFile[] = [];
  for (const [name, bytes] of Object.entries(entries)) {
    const full = name.replaceAll('\\', '/');
    if (!full.startsWith(prefix) || full.endsWith('/')) continue;
    const path = full.slice(prefix.length);
    keys.set(path, name);
    files.push({ path, bytes });
  }
  return {
    files,
    pack(changes: Change[]) {
      const result = new Map<string, Uint8Array>(Object.entries(entries));
      for (const { path, after } of changes) {
        const key = keys.get(path) ?? root + path.replaceAll('/', root.endsWith('/') ? '/' : '\\');
        if (after) result.set(key, after);
        else result.delete(key);
      }
      checkNames([...result.keys()].map((name) => name.replaceAll('\\', '/')));
      return zipSync(Object.fromEntries(result));
    },
  };
}

export async function plan(snapshot: Snapshot, after: LoadedDashboard): Promise<Change[]> {
  const { before, kind, path } = snapshot;
  if (kind === 'archive') checkNames([basename(path)]);
  const archive = kind === 'archive' ? snapshot.files[0] : undefined;
  const opened = archive && before ? members(archive.bytes, before) : undefined;
  const originals = opened?.files ?? snapshot.files;
  const previous = before ? await folderOutputs(written(before)) : [];
  const next = written(after);
  checkNames(originals.map((file) => file.path));
  checkNames(next.files.map((file) => file.path));
  const known = await Promise.all(
    originals.map(async ({ path, bytes }) => ({
      path,
      digest: await digest(bytes),
      content: previous.find((file) => file.path === path)?.content ?? null,
    })),
  );
  const { writes, removals } = unsavedChanges(await folderOutputs(next), known, isDashboardFile);
  const changes: Change[] = [];
  const renamed = new Map<string, string>();
  for (const widget of after.dashboardPackage.widgets) {
    const original = before && fileWithIdentity(before.dashboardPackage, fileIdentity(widget));
    if (original && original.fileName !== widget.fileName)
      renamed.set(widget.fileName, original.fileName);
  }
  for (const step of saveOrder(writes, removals)) {
    const name = typeof step === 'string' ? step : step.path;
    if (
      name.split('/').some((part) => isLeftAlone(name, part)) ||
      (name.includes('/') && !/^_SHFonts\/[^/]+$/.test(name))
    )
      throw new Error(`Unsafe dashboard path: ${name}`);
    const old = originals.find((file) => file.path === name);
    if (old && !previous.some((file) => file.path === name))
      throw new Error(`Would overwrite ${name}.`);
    // A rename need not reformat the widget or recompress its images.
    const from = [...renamed].find(([to]) => name === to || name.startsWith(`${to}.`));
    const source = from && from[1] + name.slice(from[0].length);
    const moved =
      source && typeof step !== 'string'
        ? known.find((file) => file.path === source && file.content === step.content)
        : undefined;
    const raw = moved && originals.find((file) => file.path === moved.path);
    changes.push({
      path: name,
      ...(source && !old && originals.some((file) => file.path === source)
        ? { renamedFrom: source }
        : {}),
      before: old?.bytes,
      after: typeof step === 'string' ? undefined : (raw?.bytes ?? (await step.bytes())),
    });
  }
  if (kind === 'folder' || !changes.length) return changes;
  const bytes = opened ? opened.pack(changes) : zipDashboardFolder(next.folderName, next.files);
  return [{ path: basename(path), before: archive?.bytes, after: bytes }];
}
