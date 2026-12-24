import { useCallback, useMemo, useRef, useState } from 'react';

interface Shown {
  readonly query: string;
  /** The key of the open entry, null for the list. */
  readonly open: string | null;
  /** A looked-up name without an entry. */
  readonly unknown: string | null;
  /** The groups opened in the list. */
  readonly expanded: ReadonlySet<string>;
}

/** Where the reference is, kept while its tab or the list is away. */
export interface ReferenceView extends Shown {
  /** Where the list and the open entry were scrolled to. */
  readonly scrollTop: (of: 'list' | 'entry') => number;
  readonly scrolled: (of: 'list' | 'entry', top: number) => void;
  readonly search: (query: string) => void;
  /** Opens an entry; with a null key, says that `name` has none. */
  readonly show: (key: string | null, name: string) => void;
  readonly back: () => void;
  readonly toggle: (group: string) => void;
}

export function useReferenceView(): ReferenceView {
  const [shown, setShown] = useState<Shown>({
    query: '',
    open: null,
    unknown: null,
    expanded: new Set(),
  });
  const scroll = useRef({ list: 0, entry: 0 });
  const search = useCallback((query: string) => {
    scroll.current.list = 0;
    setShown((previous) => ({ ...previous, query, open: null, unknown: null }));
  }, []);
  const show = useCallback((key: string | null, name: string) => {
    scroll.current.entry = 0;
    setShown((previous) => ({ ...previous, open: key, unknown: key === null ? name : null }));
  }, []);
  const back = useCallback(() => {
    setShown((previous) => ({ ...previous, open: null, unknown: null }));
  }, []);
  const toggle = useCallback((group: string) => {
    setShown((previous) => {
      const expanded = new Set(previous.expanded);
      if (!expanded.delete(group)) expanded.add(group);
      return { ...previous, expanded };
    });
  }, []);
  const scrollTop = useCallback((of: 'list' | 'entry') => scroll.current[of], []);
  const scrolled = useCallback((of: 'list' | 'entry', top: number) => {
    scroll.current[of] = top;
  }, []);
  return useMemo(
    () => ({ ...shown, scrollTop, scrolled, search, show, back, toggle }),
    [shown, scrollTop, scrolled, search, show, back, toggle],
  );
}
