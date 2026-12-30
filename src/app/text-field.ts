/** Whether `target` is somewhere text is typed or picked, which keeps its keys for itself. */
export function isTextField(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return !['checkbox', 'radio'].includes(target.type);
  return (
    // A button recording a key press.
    (target instanceof HTMLElement && target.dataset['recordsKeys'] !== undefined) ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

/** Whether `target` is a control other than a text field that Esc takes back. */
export function hasOwnEsc(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-own-esc]') !== null;
}

/** Whether `target` is in a list where Delete must not act on the items selected elsewhere. */
export function ignoresDelete(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-ignores-delete]') !== null;
}

/** Whether `target` is in a list with keys of its own, such as Delete, which are not the items'. */
export function hasOwnKeys(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-own-keys]') !== null;
}
