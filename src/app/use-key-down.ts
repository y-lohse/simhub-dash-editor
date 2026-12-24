import { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Calls the latest `onKeyDown` for every key pressed in the window; with `capture`, before what has
 * the focus gets the key.
 *
 * It listens once, for as long as the component is mounted. An effect that listens again on every
 * render loses keys: React may run it between two listeners of the same key press, and a listener
 * added then is not called for that press. The app renders up to 60 times a second.
 */
export function useKeyDown(
  onKeyDown: (event: KeyboardEvent) => void,
  { capture = false }: { capture?: boolean } = {},
): void {
  const latest = useRef(onKeyDown);
  useLayoutEffect(() => {
    latest.current = onKeyDown;
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      latest.current(event);
    };
    window.addEventListener('keydown', listener, capture);
    return () => {
      window.removeEventListener('keydown', listener, capture);
    };
  }, [capture]);
}
