import { useEffect, useRef, useState, type RefObject } from 'react';

/** Renaming a row in place of its name, which is `row`; a key that ends it goes back there. */
export function useRowRename(row: RefObject<HTMLElement | null>) {
  const [renaming, setRenaming] = useState(false);
  const focusRow = useRef(false);
  // Wait until the field no longer owns focus.
  useEffect(() => {
    if (renaming || !focusRow.current) return;
    focusRow.current = false;
    row.current?.focus();
  }, [renaming, row]);
  return {
    renaming,
    start: () => {
      setRenaming(true);
    },
    /** For `RenameField`. */
    onClose: (byKey: boolean) => {
      focusRow.current = byKey;
      setRenaming(false);
    },
  };
}
