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
