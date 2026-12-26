import { useCallback, useMemo, useState } from 'react';

const NONE: ReadonlySet<string> = new Set();

/**
 * The buttons that show their pressed look in Preview, by `pressedKey`: the one held, and the
 * toggle buttons left on. Only ever in what is drawn.
 */
export function usePreviewPresses(preview: boolean) {
  const [held, setHeld] = useState<string | null>(null);
  const [on, setOn] = useState(NONE);
  if (!preview && on !== NONE) setOn(NONE);

  const toggle = useCallback((key: string) => {
    setOn((before) => {
      const next = new Set(before);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }, []);
  const pressed = useMemo(() => (held === null ? on : new Set([...on, held])), [held, on]);

  return { pressed, setHeld, toggle };
}
