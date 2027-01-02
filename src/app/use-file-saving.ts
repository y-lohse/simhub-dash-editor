import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { flushSync } from 'react-dom';
import type { DashboardPackage, PackageFile } from '../model/dashboard';
import { drawPictures } from './draw-pictures';
import { createFileSaver, type FileSaver, type FileStatus } from './file-saver';
import {
  filePicturesAreOld,
  markExported,
  packageForFiles,
  reloadedDocument,
  savedPackage,
  withDrawnPictures,
  type OpenDocument,
} from './open-document';
import { saveInBrowser } from './save-in-browser';
import type { StoredPlace } from './stored-dashboard';
import type { TakeMoment } from './use-export';

const PICTURES_PAUSE_MS = 10_000;

export interface FileSaving {
  /** Null while the open dashboard is kept in the browser only, or its files were not looked at yet. */
  readonly status: FileStatus | null;
  /** Saves what waits, pictures included. */
  readonly settle: () => Promise<void>;
  /** Asks for the permission; must be called in a click. */
  readonly allow: () => void;
  readonly choose: FileSaver['choose'];
  /** What the browser's copy says about the files. */
  readonly stored: (document: OpenDocument) => StoredPlace | null;
  /** Says that a version changed outside was loaded. */
  readonly notice: string | null;
  readonly dismiss: () => void;
}

/** Keeps the user's own files the same as the open dashboard, if it was opened from them. */
export function useFileSaving(
  opened: OpenDocument | null,
  setOpened: Dispatch<SetStateAction<OpenDocument | null>>,
  takeMoment: RefObject<TakeMoment | null>,
  onUnreadable: (error: string) => void,
): FileSaving {
  const [reported, setReported] = useState<{ id: number; status: FileStatus } | null>(null);
  const [reloaded, setReloaded] = useState<{ version: DashboardPackage; name: string } | null>(
    null,
  );
  const current = useRef<{ id: number; saver: FileSaver } | null>(null);
  const latest = useRef(opened);
  const reloads = useRef(0);

  useLayoutEffect(() => {
    latest.current = opened;
    if (opened !== null && opened.id === current.current?.id) {
      current.current.saver.change(
        packageForFiles(opened),
        opened.history.present.source.originals,
      );
      return;
    }
    current.current?.saver.stop();
    current.current = null;
    if (opened?.place == null) return;
    const { id, place } = opened;
    const { name } = place.place;
    const saver = createFileSaver(place, packageForFiles(opened), {
      onStatus: (status) => {
        setReported({ id, status });
      },
      // Rendered at once, as opening another dashboard waits for it.
      onSaved: (version) => {
        const document = latest.current;
        if (document?.id !== id || packageForFiles(document) !== version) return;
        flushSync(() => {
          setOpened((now) => markExported(now, id, savedPackage(document)));
        });
      },
      onLoaded: (loaded, instead) => {
        // Negative, as the app counts the others up.
        const newId = --reloads.current;
        flushSync(() => {
          setOpened((now) =>
            now?.id !== id || (instead !== null && packageForFiles(now) !== instead)
              ? now
              : reloadedDocument(newId, now, loaded),
          );
        });
        if (latest.current?.id === newId) {
          setReloaded({ version: loaded.dashboardPackage, name });
        }
      },
      onUnreadable,
      persist: async () => {
        if (latest.current?.id === id) await saveInBrowser(latest.current, saver.stored());
      },
    });
    current.current = { id, saver };
  }, [opened, setOpened, onUnreadable]);

  useEffect(() => {
    // Back on the page, the files may have changed; leaving it, the pause may be too long.
    const save = () => {
      void current.current?.saver.save();
    };
    window.addEventListener('focus', save);
    document.addEventListener('visibilitychange', save);
    return () => {
      window.removeEventListener('focus', save);
      document.removeEventListener('visibilitychange', save);
    };
  }, []);

  const drawFor = useCallback(
    async (document: OpenDocument, isWanted: () => boolean) => {
      const { dashboardPackage } = document.history.present;
      const files = await newPictures(dashboardPackage, takeMoment.current);
      if (files === null || !isWanted()) return;
      flushSync(() => {
        setOpened((now) => withDrawnPictures(now, document.id, dashboardPackage, files));
      });
    },
    [setOpened, takeMoment],
  );

  const openedId = opened?.id;
  const present = opened?.history.present.dashboardPackage;
  const old = opened !== null && opened.place !== null && filePicturesAreOld(opened);
  useEffect(() => {
    if (!old) return;
    let changed = false;
    const timer = setTimeout(() => {
      if (latest.current !== null) void drawFor(latest.current, () => !changed);
    }, PICTURES_PAUSE_MS);
    return () => {
      changed = true;
      clearTimeout(timer);
    };
  }, [old, openedId, present, drawFor]);

  const status = reported !== null && reported.id === openedId ? reported.status : null;
  return {
    status,
    settle: async () => {
      const open = current.current;
      if (open === null) return;
      if (!(await open.saver.save()) || latest.current === null) return;
      if (filePicturesAreOld(latest.current)) {
        await drawFor(latest.current, () => true);
        await open.saver.save();
      }
    },
    allow: useCallback(() => {
      current.current?.saver.allow();
    }, []),
    choose: (version) => {
      current.current?.saver.choose(version);
    },
    stored: useCallback((document: OpenDocument) => {
      if (current.current?.id === document.id) return current.current.saver.stored();
      if (document.place === null) return null;
      const { place, known, planned } = document.place;
      return { handle: place.handle, known, planned };
    }, []),
    // Until the next change, which shows that it was seen.
    notice:
      reloaded !== null && reloaded.version === present
        ? `“${reloaded.name}” was changed outside the editor. You can undo this load.`
        : null,
    dismiss: () => {
      setReloaded(null);
    },
  };
}

/** Null when they cannot be made: the files then keep the ones they have. */
async function newPictures(
  dashboardPackage: DashboardPackage,
  takeMoment: TakeMoment | null,
): Promise<readonly PackageFile[] | null> {
  try {
    const moment = (await takeMoment?.()) ?? null;
    return moment === null ? null : (await drawPictures(dashboardPackage, moment)).files;
  } catch {
    return null;
  }
}
