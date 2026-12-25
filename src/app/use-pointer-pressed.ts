import { useEffect, useRef, type RefObject } from 'react';

const RELEASES = ['pointerup', 'pointercancel', 'contextmenu', 'blur'];

/** Whether the main button is held down anywhere, as it is while something is dragged or drawn. */
export function usePointerPressed(): RefObject<boolean> {
  const pressed = useRef(false);
  useEffect(() => {
    const press = (event: PointerEvent) => {
      if (event.button === 0) pressed.current = true;
    };
    const release = () => {
      pressed.current = false;
    };
    window.addEventListener('pointerdown', press, true);
    for (const type of RELEASES) window.addEventListener(type, release, true);
    return () => {
      window.removeEventListener('pointerdown', press, true);
      for (const type of RELEASES) window.removeEventListener(type, release, true);
    };
  }, []);
  return pressed;
}
