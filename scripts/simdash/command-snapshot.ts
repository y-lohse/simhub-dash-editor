import { realpathSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, basename, join } from 'node:path';
import type { LoadedDashboard } from '../../src/app/editor-file';
import { isSimhubdash, loadFolder, loadSimhubdash } from '../../src/app/load-dashboard';
import { isLeftAlone, type PackageFile } from '../../src/model/dashboard-files';

export interface Snapshot {
  readonly parent: string | null;
  readonly path: string;
  readonly kind: 'folder' | 'archive';
  /** Original bytes, folder-relative paths or one archive under its own name. */
  readonly files: readonly PackageFile[];
  /** Null only for a destination that did not exist. */
  readonly before: LoadedDashboard | null;
}

export function folderFiles(root: string, parent: string): PackageFile[] {
  const files: PackageFile[] = [];
  for (const entry of readdirSync(join(root, parent), { withFileTypes: true })) {
    const path = parent + entry.name;
    if (isLeftAlone(path, entry.name)) continue;
    if (entry.isDirectory()) files.push(...folderFiles(root, `${path}/`));
    else if (entry.isFile())
      files.push({ path, bytes: new Uint8Array(readFileSync(join(root, path))) });
    else throw new Error(`Not a regular dashboard file or directory: ${path}.`);
  }
  return files;
}

export function readSnapshot(path: string): Snapshot | { error: string } {
  const parent = lstatSync(dirname(path), { throwIfNoEntry: false })
    ? realpathSync(dirname(path))
    : null;
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat)
    return {
      parent,
      path,
      kind: isSimhubdash(path) ? 'archive' : 'folder',
      files: [],
      before: null,
    };
  const name = basename(path);
  if (stat.isDirectory()) {
    const files = folderFiles(path, '');
    const before = loadFolder(
      files.map((file) => ({ path: `${name}/${file.path}`, bytes: file.bytes })),
    );
    if (!before.ok) return before;
    return { parent, path, kind: 'folder', files, before };
  }
  if (!stat.isFile() || !isSimhubdash(name))
    return { error: 'Expected a dashboard folder or a regular .simhubdash file.' };
  const bytes = new Uint8Array(readFileSync(path));
  const before = loadSimhubdash(bytes);
  if (!before.ok) return before;
  return { parent, path, kind: 'archive', files: [{ path: name, bytes }], before };
}
