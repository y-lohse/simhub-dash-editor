import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DashboardPackage } from '../model/dashboard';
import { readSaved } from './browser-store';
import { reopenedPlace, type OpenedPlace } from './known-files';
import { restoredDocument, type OpenDocument } from './open-document';
import { placeOf } from './place';
import { saveInBrowser } from './save-in-browser';
import { createSaver, failureReason, type SaveStatus } from './saver';
import { fromStored, placeIn, writtenDashboard, type StoredPlace } from './stored-dashboard';

// Long enough that dragging and typing are not interrupted.
const PAUSE_MS = 500;

/**
 * Reads the saved dashboard once, then saves the open one after each change and when the page is
 * hidden. `onRestored` gets the saved dashboard, the reason it can't be read, or neither.
 */
export function useSaving(
  opened: OpenDocument | null,
  onRestored: (document: OpenDocument | null, error: string | null) => void,
  storedPlace: (document: OpenDocument) => StoredPlace | null,
): SaveStatus {
  const [status, setStatus] = useState<SaveStatus>({ kind: 'saved' });
  const [saver] = useState(() => createSaver(setStatus, PAUSE_MS));
  // The document the browser has, or is getting.
  const saved = useRef<OpenDocument | null>(null);

  useEffect(() => {
    let cancelled = false;
    void restore()
      .catch((reason: unknown) => ({ document: null, error: failureReason(reason) }))
      .then(({ document, error }) => {
        if (cancelled) return;
        saved.current = document;
        onRestored(document, error);
      });
    return () => {
      cancelled = true;
    };
  }, [onRestored]);

  // A layout effect, so that the change is never on the page with the status still "saved", and a
  // page that closes then has the write waiting.
  useLayoutEffect(() => {
    const previous = saved.current;
    if (opened === null || opened === previous) return;
    saved.current = opened;
    // Opening and exporting are single actions: nothing to wait for.
    const now = previous?.id !== opened.id || previous.exported !== opened.exported;
    saver.change(() => saveInBrowser(opened, storedPlace(opened)), now);
  }, [opened, saver, storedPlace]);

  // An asynchronous write started as the page closes may not finish; hiding comes earlier.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') saver.flush();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    // A reload hides the page only as it goes; this comes while there is still time to write.
    window.addEventListener('beforeunload', saver.flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeunload', saver.flush);
    };
  }, [saver]);

  const open = opened !== null;
  useEffect(() => {
    // Absent outside secure contexts. A refusal changes nothing about saving.
    if (open && 'storage' in navigator) void navigator.storage.persist().catch(() => false);
  }, [open]);

  return status;
}

/** The dashboard the browser has, the reason it can't be read, or neither. */
export async function restore(): Promise<{ document: OpenDocument | null; error: string | null }> {
  const record = await readSaved();
  if (record === undefined) return { document: null, error: null };
  const result = fromStored(record);
  if (!result.ok) return { document: null, error: result.error };
  const place = await restoredPlace(record, result.saved);
  return { document: { ...restoredDocument(result), place }, error: null };
}

async function restoredPlace(
  record: unknown,
  saved: DashboardPackage,
): Promise<OpenedPlace | null> {
  const stored = placeIn(record);
  if (stored === null) return null;
  const { place, folderName, files } = stored;
  return reopenedPlace(
    placeOf(place.handle),
    place,
    { folderName, main: saved.main.fileName, files },
    writtenDashboard(saved),
  );
}
