import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { modalOpen } from './modal-open';
import { isTextField } from './text-field';
import { useKeyDown } from './use-key-down';
import { usePointerHeld } from './use-pointer-held';

export interface ButtonTries {
  /** Whether B is held, so that the pointer presses the dashboard's buttons and nothing else. */
  readonly trying: boolean;
  /** The buttons that show their pressed look, by `pressedKey`: the one held, and the toggles on. */
  readonly pressed: ReadonlySet<string>;
  /** The button held, by its `pressedKey`; null once it is let go. */
  readonly setHeld: (key: string | null) => void;
  /** A toggle button was clicked: pressed and released on it. */
  readonly toggle: (key: string) => void;
}

const NONE: ReadonlySet<string> = new Set();

// The release of a letter may never arrive once one of these is down, as with Cmd on a Mac.
const SHORTCUT_KEYS = ['Control', 'Meta', 'Alt'];

/**
 * The dashboard's buttons, tried by holding B while the canvas is `live`. What is pressed is only
 * ever in what is drawn. Call it after the hooks that keep every key while they drag.
 */
export function useButtonTries(live: boolean): ButtonTries {
  const [trying, setTrying] = useState(false);
  /** The physical key held, whatever it types by the time it is released. */
  const code = useRef<string | null>(null);
  const pointerHeld = usePointerHeld();
  const [held, setHeld] = useState<string | null>(null);
  const [on, setOn] = useState(NONE);
  if (!live && trying) setTrying(false);

  useKeyDown(
    (event) => {
      if (SHORTCUT_KEYS.includes(event.key)) {
        setTrying(false);
        return;
      }
      if (!live || !isB(event) || event.defaultPrevented || modalOpen()) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (isTextField(event.target)) return;
      if (document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
      // Firefox can be set to search the page as soon as a letter is typed.
      event.preventDefault();
      if (event.repeat || pointerHeld.current) return;
      code.current = event.code;
      setTrying(true);
    },
    { capture: true },
  );

  useEffect(() => {
    const end = () => {
      setTrying(false);
    };
    const release = (event: KeyboardEvent) => {
      if (event.code === code.current) end();
    };
    window.addEventListener('keyup', release, true);
    // The release goes to another window, or to the browser's own menu.
    window.addEventListener('blur', end);
    window.addEventListener('contextmenu', end);
    return () => {
      window.removeEventListener('keyup', release, true);
      window.removeEventListener('blur', end);
      window.removeEventListener('contextmenu', end);
    };
  }, []);

  const toggle = useCallback((key: string) => {
    setOn((before) => {
      const next = new Set(before);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }, []);
  const pressed = useMemo(() => (held === null ? on : new Set([...on, held])), [held, on]);

  return { trying, pressed, setHeld, toggle };
}

/** The letter as the layout types it; its place on a layout without Latin letters. */
function isB({ key, code }: KeyboardEvent): boolean {
  return /^[a-z]$/i.test(key) ? key.toLowerCase() === 'b' : code === 'KeyB';
}
