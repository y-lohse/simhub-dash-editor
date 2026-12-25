import { useEffect, useRef, type RefObject } from 'react';

/**
 * Whether the main button is down somewhere: an item dragged, a box drawn or the canvas panned. No
 * key may then change what is under the pointer.
 */
export function usePointerHeld(): RefObject<boolean> {
  const pressed = useRef(false);
  useEffect(() => {
    const press = (event: PointerEvent) => {
      if (event.button === 0) pressed.current = true;
    };
    const release = () => {
      pressed.current = false;
    };
    window.addEventListener('pointerdown', press, true);
    for (const type of ['pointerup', 'pointercancel', 'contextmenu', 'blur']) {
      window.addEventListener(type, release, true);
    }
    return () => {
      window.removeEventListener('pointerdown', press, true);
      for (const type of ['pointerup', 'pointercancel', 'contextmenu', 'blur']) {
        window.removeEventListener(type, release, true);
      }
    };
  }, []);
  return pressed;
}
