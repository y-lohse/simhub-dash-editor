import { createHash, randomUUID } from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, sep } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import type { Change } from './command-plan';

function userData() {
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support');
  if (process.platform === 'win32')
    return process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
  return process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
}

function backupDirectory(dashboard: string) {
  const data = userData();
  if (!isAbsolute(data)) throw new Error('Expected an absolute user data path.');
  let parent = data;
  const missing = ['simdash', 'backups'];
  while (!lstatSync(parent, { throwIfNoEntry: false })) {
    if (dirname(parent) === parent) throw new Error('User data location is unavailable.');
    missing.unshift(basename(parent));
    parent = dirname(parent);
  }
  parent = realpathSync(parent);
  const target = realpathSync(dashboard).normalize().toLowerCase();
  const destination = join(parent, ...missing)
    .normalize()
    .toLowerCase();
  if (
    target === destination ||
    destination.startsWith(target.endsWith(sep) ? target : target + sep) ||
    target.startsWith(destination + sep)
  )
    throw new Error('Backup location overlaps the dashboard.');
  for (const part of missing) {
    parent = join(parent, part);
    const stat = lstatSync(parent, { throwIfNoEntry: false });
    if (!stat) mkdirSync(parent, { mode: 0o700 });
    else if (!stat.isDirectory()) throw new Error(`Unsafe backup directory: ${parent}`);
  }
  return parent;
}

const checksum = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export function backup(dashboard: string, changes: Change[]) {
  const originals = changes.flatMap(({ path, before }) =>
    before ? [[`originals/${path}`, before] as const] : [],
  );
  if (!originals.length) return null;
  const directory = backupDirectory(dashboard);
  const added = changes.filter((change) => !change.before).map((change) => change.path);
  const bytes = zipSync(
    {
      ...Object.fromEntries(originals),
      'restore.json': strToU8(JSON.stringify({ dashboard, added }, null, 2)),
    },
    { level: 0 },
  );
  const path = join(
    directory,
    `simdash-${String(Date.now())}-${randomUUID()}-${checksum(bytes)}.zip`,
  );
  writeFileSync(path, bytes, { flag: 'wx', mode: 0o600, flush: true });
  if (!readFileSync(path).equals(bytes)) throw new Error(`Could not verify backup: ${path}`);
  return path;
}

export function prune(latest: string) {
  const directory = dirname(latest);
  if (realpathSync(directory) !== directory) throw new Error('Backup directory changed.');
  const runs = readdirSync(directory, { withFileTypes: true }).filter(
    (file) =>
      file.isFile() &&
      /^simdash-\d{13}-[a-f0-9-]{36}-[a-f0-9]{64}\.zip$/.test(file.name) &&
      file.name !== basename(latest),
  );
  if (runs.length < 20) return;
  let kept = 1;
  for (const { name } of runs.sort((a, b) => b.name.localeCompare(a.name))) {
    const path = join(directory, name);
    if (!name.endsWith(`-${checksum(readFileSync(path))}.zip`)) continue;
    if (++kept > 20) unlinkSync(path);
  }
}
