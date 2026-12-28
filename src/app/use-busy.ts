import { useEffect, useRef, useState } from 'react';
import { isTextField } from './text-field';

/** What the user is in the middle of, which the screen must not change under. */
export type Busy = 'drag' | 'typing' | null;

/** `onStart` runs in the event that starts either, so what it sets is drawn with it. */
export function useBusy(onStart: () => void): Busy {
  const [dragging, setDragging] = useState(false);
  const [typing, setTyping] = useState(false);
  const start = useRef(onStart);
  useEffect(() => {
    start.current = onStart;
  }, [onStart]);

  useEffect(() => {
    // A native drag cancels the pointer that started it, so it is followed by itself.
    let pressed = false;
    let carried = false;
    const update = () => {
      if (pressed || carried) start.current();
      setDragging(pressed || carried);
    };
    const press = (event: PointerEvent) => {
      // A drag whose source is gone never says that it ended.
      carried = false;
      if ((event.button === 0 || event.button === 1) && !playsGame(event.target)) pressed = true;
      update();
    };
    const release = () => {
      pressed = false;
      update();
    };
    const carry = () => {
      carried = true;
      update();
    };
    const drop = () => {
      carried = false;
      update();
    };
    const type = (target: EventTarget | null) => {
      const next = isTyping(target);
      if (next) start.current();
      setTyping(next);
    };
    const focus = (event: FocusEvent) => {
      type(event.target);
    };
    const blur = (event: FocusEvent) => {
      // The window losing the focus leaves the field as the active one.
      if (event.relatedTarget === null && document.activeElement === event.target) return;
      type(event.relatedTarget);
    };

    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    window.addEventListener('pointerdown', press, options);
    for (const name of ['pointerup', 'pointercancel', 'contextmenu']) {
      window.addEventListener(name, release, options);
    }
    // The window itself, not an element: a press takes the focus from a button.
    window.addEventListener('blur', release, { signal: listeners.signal });
    window.addEventListener('dragstart', carry, options);
    window.addEventListener('dragend', drop, options);
    window.addEventListener('drop', drop, options);
    window.addEventListener('focusin', focus, options);
    window.addEventListener('focusout', blur, options);
    return () => {
      listeners.abort();
    };
  }, []);

  return dragging ? 'drag' : typing ? 'typing' : null;
}

function isTyping(target: EventTarget | null): boolean {
  // A read-only input is a list to pick from.
  const picks = target instanceof HTMLInputElement && target.readOnly;
  return isTextField(target) && !picks && !playsGame(target);
}

/** Whether `target` sets what the game sends, where the screen is to follow at once. */
function playsGame(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-plays-game]') !== null;
}
