import { useEffect, useRef, useState, type RefObject } from 'react';

/** Renaming a row in place of its name, which is `button`; a key that ends it goes back there. */
export function useRowRename(button: RefObject<HTMLButtonElement | null>) {
  const [renaming, setRenaming] = useState(false);
  const focusButton = useRef(false);
  // The button is back only once the field is gone.
  useEffect(() => {
    if (renaming || !focusButton.current) return;
    focusButton.current = false;
    button.current?.focus();
  }, [renaming, button]);
  return {
    renaming,
    start: () => {
      setRenaming(true);
    },
    /** For `RenameField`. */
    onClose: (byKey: boolean) => {
      focusButton.current = byKey;
      setRenaming(false);
    },
  };
}
