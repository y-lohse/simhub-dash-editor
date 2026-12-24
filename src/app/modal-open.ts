/** Whether a dialog is open that the rest of the page waits for; a popover is not one. */
export function modalOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}
