import { randomUUID } from 'node:crypto';
import {
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { sameOnSomeDisks } from '../../src/app/known-files';
import { isDashboardFile } from '../../src/model/dashboard-files';
import { backup, prune } from './command-backup';
import type { Writer } from './command-change';
import { plan, type Change } from './command-plan';
import { folderFiles, type Snapshot } from './command-snapshot';

const stat = (path: string) => lstatSync(path, { throwIfNoEntry: false });
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function conflict(path: string): never {
  throw new Error(`Dashboard changed or path is unsafe: ${path}. Read it again before retrying.`);
}

function checkFile(path: string, expected: Uint8Array | undefined) {
  const info = stat(path);
  if (expected === undefined) {
    if (info) conflict(path);
  } else if (!info?.isFile() || !readFileSync(path).equals(expected)) conflict(path);
}

function checkSnapshot(snapshot: Snapshot) {
  const { path, kind, before, files } = snapshot;
  if (!before || kind === 'archive') {
    checkFile(path, files[0]?.bytes);
    return;
  }
  if (!stat(path)?.isDirectory()) conflict(path);
  const now = folderFiles(path, '').filter((file) => isDashboardFile(file.path));
  const expected = files.filter((file) => isDashboardFile(file.path));
  if (now.length !== expected.length) conflict(path);
  for (const file of now) {
    const old = expected.find((each) => each.path === file.path);
    if (!old || !Buffer.from(file.bytes).equals(old.bytes)) conflict(file.path);
  }
}

function install(snapshot: Snapshot, changes: Change[]) {
  const { path, kind, before } = snapshot;
  const root = kind === 'folder' ? path : dirname(path);
  const directories: string[] = [];
  let published = false;
  const undo: (() => void)[] = [];
  const temporary = new Map<string, Uint8Array>();
  const failures: string[] = [];
  const attempt = (action: () => void) => {
    try {
      action();
    } catch (error) {
      failures.push(message(error));
    }
  };
  const directory = (dir: string) => {
    mkdirSync(dir);
    directories.unshift(dir);
  };
  const guard = (target: string) => {
    if (
      !stat(root)?.isDirectory() ||
      !stat(dirname(target))?.isDirectory() ||
      realpathSync(dirname(path)) !== snapshot.parent
    )
      conflict(target);
  };
  const stage = (target: string, bytes: Uint8Array) => {
    guard(target);
    const file = join(dirname(target), `.simdash-${randomUUID()}`);
    writeFileSync(file, bytes, { flag: 'wx', mode: 0o600, flush: true });
    temporary.set(file, bytes);
    return file;
  };
  const apply = (target: string, old: Uint8Array | undefined, file: string | undefined) => {
    guard(target);
    if (file) checkFile(file, temporary.get(file));
    checkFile(target, old);
    if (!file) unlinkSync(target);
    // Unlike rename, link fails if another writer claimed a new name.
    else if (!old) linkSync(file, target);
    else {
      renameSync(file, target);
      temporary.delete(file);
    }
  };
  try {
    if (realpathSync(dirname(path)) !== snapshot.parent) conflict(path);
    if (!before && readdirSync(dirname(path)).some((name) => sameOnSomeDisks(name, basename(path))))
      conflict(path);
    if (!before && kind === 'folder') directory(root);
    const staged = changes.map((change) => {
      const target = join(root, change.path);
      const parent = dirname(target);
      if (parent !== root && !stat(parent)) {
        guard(join(root, basename(parent)));
        if (readdirSync(root).some((name) => sameOnSomeDisks(name, basename(parent))))
          conflict(parent);
        directory(parent);
      }
      guard(target);
      if (!change.before) {
        const aliases = readdirSync(parent).filter((name) =>
          sameOnSomeDisks(name, basename(target)),
        );
        for (const name of aliases)
          if (!changes.some((old) => !old.after && join(root, old.path) === join(parent, name)))
            conflict(target);
      }
      return { change, target, file: change.after && stage(target, change.after) };
    });
    if (before) checkSnapshot(snapshot);
    else if (kind === 'folder' && folderFiles(root, '').length) conflict(root);
    for (const { change, target, file } of staged) {
      apply(target, change.before, file);
      undo.push(() => {
        apply(target, change.after, change.before && stage(target, change.before));
      });
    }
    published = true;
  } catch (error) {
    failures.push(message(error));
    for (const action of undo.reverse()) attempt(action);
  } finally {
    for (const [file, bytes] of temporary)
      attempt(() => {
        guard(file);
        checkFile(file, bytes);
        unlinkSync(file);
      });
    if (!published)
      for (const dir of directories)
        attempt(() => {
          if (realpathSync(dirname(path)) !== snapshot.parent || !stat(root)?.isDirectory())
            conflict(dir);
          rmdirSync(dir);
        });
  }
  if (published && failures.length)
    failures.unshift('Changes applied, but temporary file cleanup failed.');
  if (failures.length) throw new Error(failures.join('\n'));
}

export const writeChanges: Writer = async (snapshot, after) => {
  let saved: string | null = null;
  try {
    const changes = await plan(snapshot, after);
    if (realpathSync(dirname(snapshot.path)) !== snapshot.parent) conflict(snapshot.path);
    checkSnapshot(snapshot);
    if (!changes.length) return { backup: null };
    saved = backup(snapshot.path, changes);
    install(snapshot, changes);
    if (saved) {
      try {
        prune(saved);
      } catch (error) {
        return {
          error: `Changes applied, but backup cleanup failed: ${message(error)}. Backup: ${saved}`,
        };
      }
    }
    return { backup: saved };
  } catch (error) {
    return {
      error: `${message(error)}${saved ? `\nCheck the files before retrying. Backup: ${saved}` : ''}`,
    };
  }
};
