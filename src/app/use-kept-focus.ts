import { useEffect, useRef, type RefObject } from 'react';

/**
 * For the root of a dialog's content, which needs `tabIndex={-1}`: takes the focus when what had it
 * is gone, so that Tab goes on in the dialog and not on the page behind it.
 */
export function useKeptFocus(): RefObject<HTMLDivElement | null> {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) root.current?.focus();
  });
  return root;
}
