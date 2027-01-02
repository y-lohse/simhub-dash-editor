// Saves the open dashboard to the user's files: docs/decisions/0044-saving-to-the-users-files.md.
import type { DashboardPackage } from '../model/dashboard';
import { digest } from './digest';
import {
  compareWithDisk,
  openPlace,
  originalKey,
  unsavedChanges,
  type KnownFile,
  type OpenedPlace,
  type OpenResult,
  type PlannedChange,
} from './known-files';
import { writtenDashboard, type StoredPlace } from './stored-dashboard';

export type FileStatus =
  | { readonly kind: 'saving' }
  | { readonly kind: 'saved' }
  | { readonly kind: 'not-allowed' }
  /** Both the open dashboard and the files changed: the user has to choose. */
  | { readonly kind: 'changed-outside' }
  | { readonly kind: 'failed'; readonly reason: string };

export interface FileSaverEvents {
  readonly onStatus: (status: FileStatus) => void;
  /** The files hold `version`. */
  readonly onSaved: (version: DashboardPackage) => void;
  /**
   * The files were changed outside and read again. `instead` is the version they replace, null for
   * whichever is open.
   */
  readonly onLoaded: (loaded: OpenResult & { ok: true }, instead: DashboardPackage | null) => void;
  /** The version on disk, which the user chose, cannot be opened. */
  readonly onUnreadable: (error: string) => void;
  /** Updates the browser's copy, `stored` included. */
  readonly persist: () => Promise<void>;
}

export interface FileSaver {
  /** Saves `version` after a pause. */
  readonly change: (version: DashboardPackage, originals?: Originals) => void;
  /** Compares with the files and saves what they lack, at once; whether they hold everything. */
  readonly save: () => Promise<boolean>;
  /** Must be called in a click. */
  readonly allow: () => void;
  /** The answer when both sides changed. */
  readonly choose: (version: 'disk' | 'mine') => void;
  readonly stored: () => StoredPlace;
  readonly stop: () => void;
}

// After the browser's copy is saved.
const PAUSE_MS = 1000;
const RETRY_MS = 10_000;

// A save can have its own zip timestamps. Keep only the latest save per load, not every edit.
type Originals = OpenedPlace['originals'];
const lastSaved = new WeakMap<Originals, Originals>();

export function createFileSaver(
  { place, known: knownAtFirst, planned: plannedBefore, originals }: OpenedPlace,
  first: DashboardPackage,
  events: FileSaverEvents,
): FileSaver {
  let known = knownAtFirst;
  let planned = plannedBefore;
  let wanted = first;
  let wantedOriginals = originals;
  let status: FileStatus = { kind: 'saved' };
  /** The files as they were when the user was asked. */
  let conflict: readonly KnownFile[] | null = null;
  let running: Promise<void> | null = null;
  let again = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const report = (next: FileStatus) => {
    status = next;
    if (!stopped) events.onStatus(next);
  };
  const isAllowed = async () =>
    (await place.handle.queryPermission({ mode: 'readwrite' })) === 'granted';

  /** Whether the files are as the editor knows them; if not, loads them or has the user asked. */
  const checkDisk = async (version: DashboardPackage, unsaved: () => boolean) => {
    const compared = await compareWithDisk(await place.list(), known, planned, place.isDashboards);
    if (!compared.changedOutside) {
      known = compared.known;
      return true;
    }
    if (unsaved()) {
      conflict = compared.known;
      report({ kind: 'changed-outside' });
      return false;
    }
    const loaded = await openPlace(place);
    if (loaded.ok) events.onLoaded(loaded, version);
    else throw new Error(`the version on disk cannot be opened: ${loaded.error}`);
    return false;
  };

  const sync = async () => {
    const version = wanted;
    const source = wantedOriginals;
    const bytesOfLoad = lastSaved.get(source) ?? source;
    if (!(await isAllowed())) {
      report({ kind: 'not-allowed' });
      return;
    }
    const outputs = await place.outputs(writtenDashboard(version));
    const find = () => unsavedChanges(outputs, known, place.isDashboards, bytesOfLoad);
    const isUnsaved = () => {
      const { writes, removals } = find();
      return writes.length + removals.length > 0;
    };
    if (!(await checkDisk(version, isUnsaved))) return;
    // What came of it is known now.
    planned = [];
    if (isUnsaved()) {
      const { writes, removals } = find();
      const files = await Promise.all(
        writes.map(async (output) => {
          const { path, content } = output;
          const bytes = bytesOfLoad.get(originalKey(output))?.bytes ?? (await output.bytes());
          return { path, content, bytes, digest: await digest(bytes) };
        }),
      );
      planned = [
        ...files.map(({ path, content, digest }) => ({ path, content, digest })),
        ...removals.map((path): PlannedChange => ({ path, content: '', digest: null })),
      ];
      // First, so that after a crash the editor knows its own files. The files matter more than the
      // browser's copy, which reports its own failures.
      await events.persist().catch(() => undefined);
      // Again, as all of this took a moment.
      if (!(await checkDisk(version, () => true))) return;
      if (stopped) return;
      await write(files, removals);
      if (files.some((file) => !bytesOfLoad.has(originalKey(file)))) {
        const saved = new Map(source);
        for (const file of files) saved.set(originalKey(file), file);
        lastSaved.set(source, saved);
      }
      planned = [];
      await events.persist().catch(() => undefined);
    }
    if (wanted !== version) return;
    report({ kind: 'saved' });
    events.onSaved(version);
  };

  const write = async (
    files: readonly { path: string; content: string; bytes: Uint8Array; digest: string }[],
    removals: readonly string[],
  ) => {
    const left = new Set(removals);
    const remove = async (path: string) => {
      await place.remove(path);
      left.delete(path);
      known = known.filter((file) => file.path !== path);
    };
    for (const { path, content, bytes, digest: written } of files) {
      const before = known.find((file) => file.path === path);
      let lastModified = before?.lastModified;
      if (lastModified === undefined || before?.digest !== written) {
        // Where "Dial" and "dial" are one file, deleting the old name later would delete this one.
        for (const old of left) if (sameOnSomeDisks(old, path)) await remove(old);
        lastModified = await place.write(path, bytes);
      }
      known = [
        ...known.filter((file) => file.path !== path),
        { path, content, digest: written, size: bytes.length, lastModified },
      ];
    }
    for (const path of left) await remove(path);
  };

  const attempt = async () => {
    try {
      await sync();
    } catch (error) {
      const refused = isNamed(error, 'NotAllowedError') && !(await isAllowed().catch(() => true));
      if (refused) report({ kind: 'not-allowed' });
      else {
        report({ kind: 'failed', reason: fileFailureReason(error) });
        schedule(RETRY_MS);
      }
    }
  };

  const run = (): Promise<void> => {
    clearTimeout(timer);
    if (running !== null) {
      again = true;
      return running;
    }
    if (stopped || conflict !== null) return Promise.resolve();
    running = (async () => {
      do {
        again = false;
        await attempt();
        // `again` is set by calls made meanwhile.
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      } while (again && !stopped && conflict === null);
    })().finally(() => {
      running = null;
    });
    return running;
  };

  const schedule = (ms: number) => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void run(), ms);
  };

  const loadFromDisk = async () => {
    const loaded = await openPlace(place).catch((error: unknown): OpenResult => ({
      ok: false,
      error: fileFailureReason(error),
    }));
    if (loaded.ok) events.onLoaded(loaded, null);
    else events.onUnreadable(loaded.error);
  };

  void run();
  return {
    change: (version, source = originals) => {
      if (version === wanted) return;
      wanted = version;
      wantedOriginals = source;
      if (conflict !== null) return;
      if (status.kind === 'saved') report({ kind: 'saving' });
      schedule(PAUSE_MS);
    },
    save: async () => {
      let saving: DashboardPackage;
      do {
        saving = wanted;
        await run();
      } while (saving !== wanted);
      return status.kind === 'saved';
    },
    allow: () => {
      // A refusal leaves everything as it is.
      void place.handle
        .requestPermission({ mode: 'readwrite' })
        .catch(() => undefined)
        .then(run);
    },
    choose: (version) => {
      if (conflict === null) return;
      if (version === 'disk') {
        void loadFromDisk();
        return;
      }
      known = conflict;
      planned = [];
      conflict = null;
      report({ kind: 'saving' });
      void run();
    },
    stored: () => ({ handle: place.handle, known, planned }),
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

const sameOnSomeDisks = (a: string, b: string) =>
  a.normalize().toLowerCase() === b.normalize().toLowerCase();

const isNamed = (error: unknown, name: string) =>
  (error instanceof Error || error instanceof DOMException) && error.name === name;

/** Why the files could not be read or written, in words for the user. */
export function fileFailureReason(error: unknown): string {
  if (!(error instanceof Error || error instanceof DOMException)) return String(error);
  switch (error.name) {
    case 'NotFoundError':
      return 'it was moved or deleted';
    case 'NotAllowedError':
      return 'there is no permission to write it';
    case 'QuotaExceededError':
      return 'the disk is full';
    case 'NoModificationAllowedError':
      return 'another program is using it';
    case 'NotReadableError':
      return 'it cannot be read';
    default:
      return error.message;
  }
}
