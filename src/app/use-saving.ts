import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { readSaved, writeSaved } from './browser-store';
import {
  hasUnexportedChanges,
  picturesAreCurrent,
  restoredDocument,
  type OpenDocument,
} from './open-document';
import { createSaver, failureReason, type SaveStatus } from './saver';
import { fromStored, toStored, type RestoreResult } from './stored-dashboard';

// Long enough that dragging and typing are not interrupted.
const PAUSE_MS = 500;

/**
 * Reads the saved dashboard once, then saves the open one after each change and when the page is
 * hidden. `onRestored` gets the saved dashboard, the reason it can't be read, or neither.
 */
export function useSaving(
  opened: OpenDocument | null,
  onRestored: (document: OpenDocument | null, error: string | null) => void,
): SaveStatus {
  const [status, setStatus] = useState<SaveStatus>({ kind: 'saved' });
  const [saver] = useState(() => createSaver(setStatus, PAUSE_MS));
  // The document the browser has, or is getting.
  const saved = useRef<OpenDocument | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readSaved()
      .then((record): RestoreResult | null => (record === undefined ? null : fromStored(record)))
      .catch((reason: unknown): RestoreResult => ({ ok: false, error: failureReason(reason) }))
      .then((result) => {
        if (cancelled) return;
        if (result === null || !result.ok) {
          onRestored(null, result?.error ?? null);
          return;
        }
        saved.current = restoredDocument(result);
        onRestored(saved.current, null);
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
    const { dashboardPackage, guides } = opened.history.present;
    saver.change(
      () =>
        writeSaved(
          toStored(
            dashboardPackage,
            hasUnexportedChanges(opened),
            !picturesAreCurrent(opened),
            opened.testState,
            guides,
          ),
        ),
      now,
    );
  }, [opened, saver]);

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
