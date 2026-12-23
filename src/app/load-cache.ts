/** Resources loaded from source objects, each source once for as long as it is kept. */
export interface LoadCache<Source, Loaded> {
  readonly get: (source: Source) => Promise<Loaded>;
  /** Forgets every other source and releases what was, or still is being, loaded from it. */
  readonly keepOnly: (sources: Iterable<Source>) => void;
}

export function createLoadCache<Source, Loaded>(
  load: (source: Source) => Promise<Loaded>,
  release: (loaded: Loaded) => void,
): LoadCache<Source, Loaded> {
  const entries = new Map<Source, Promise<Loaded>>();
  return {
    get(source) {
      const known = entries.get(source);
      if (known !== undefined) return known;
      const loading = load(source);
      entries.set(source, loading);
      return loading;
    },
    keepOnly(sources) {
      const kept = new Set(sources);
      for (const [source, loading] of entries) {
        if (kept.has(source)) continue;
        entries.delete(source);
        // A failed load leaves nothing to release; whoever asked for it handles the failure.
        loading.then(release, () => undefined);
      }
    },
  };
}
