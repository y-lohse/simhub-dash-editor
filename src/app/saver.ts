export type SaveStatus =
  | { readonly kind: 'saving' }
  | { readonly kind: 'saved' }
  | { readonly kind: 'failed'; readonly reason: string };

export interface Saver {
  /** `write` replaces any write still waiting; it runs after a pause, or `now`. */
  change: (write: () => Promise<void>, now: boolean) => void;
  /** Runs the waiting write at once. */
  flush: () => void;
}

/**
 * Writes are started in the order of the changes and may overlap: IndexedDB applies them in that
 * order, and only the latest one started reports how it went.
 */
export function createSaver(onStatus: (status: SaveStatus) => void, pauseMs: number): Saver {
  let waiting: (() => Promise<void>) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let started = 0;
  // A failure stays shown until a write succeeds.
  let failed = false;

  const flush = () => {
    clearTimeout(timer);
    const write = waiting;
    if (write === null) return;
    waiting = null;
    const id = ++started;
    // In an executor, so that a write that throws is a failed save too.
    void new Promise<void>((resolve) => {
      resolve(write());
    }).then(
      () => {
        if (id !== started) return;
        failed = false;
        onStatus({ kind: waiting === null ? 'saved' : 'saving' });
      },
      (error: unknown) => {
        if (id !== started) return;
        failed = true;
        onStatus({ kind: 'failed', reason: failureReason(error) });
      },
    );
  };

  return {
    change: (write, now) => {
      waiting = write;
      clearTimeout(timer);
      if (!failed) onStatus({ kind: 'saving' });
      if (now) flush();
      else timer = setTimeout(flush, pauseMs);
    },
    flush,
  };
}

/** Why the browser refused, in words for the user. */
export function failureReason(error: unknown): string {
  if (!(error instanceof Error || error instanceof DOMException)) return String(error);
  if (error.name === 'QuotaExceededError') return "the browser's storage is full";
  if (error.name === 'SecurityError' || error.name === 'InvalidStateError') {
    return 'the browser blocks storage for this page';
  }
  return error.message;
}
