import { useRef, useState, type RefObject } from 'react';
import type { NewItemKind } from '../model/new-items';
import { modalOpen } from './modal-open';
import { isTextField } from './text-field';
import { useKeyDown } from './use-key-down';

/** The keys that add an item, as in Figma. */
export const TOOL_KEYS: Partial<Record<NewItemKind, string>> = {
  TextItem: 'T',
  RectangleItem: 'R',
  EllipseItem: 'O',
};

export interface Tool {
  /** The type of item being placed; null while selecting. */
  readonly picked: NewItemKind | null;
  readonly pick: (kind: NewItemKind | null) => void;
  /** Set while an item is being drawn, to what drops it. */
  readonly drawingRef: RefObject<(() => void) | null>;
}

// What changes the box being drawn: a square, and no snapping.
const MODIFIERS = ['Shift', 'Control', 'Meta', 'Alt'];

/**
 * The floating bar's choice and its keys. Call it before the other hooks that read keys: while an
 * item is being drawn it keeps every key from them, and its Esc from the selection.
 */
export function useTool(preview: boolean): Tool {
  const [picked, pick] = useState<NewItemKind | null>(null);
  const drawingRef = useRef<(() => void) | null>(null);
  if (preview && picked !== null) pick(null);

  useKeyDown(
    (event) => {
      if (drawingRef.current !== null) {
        if (MODIFIERS.includes(event.key)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.key !== 'Escape') return;
        drawingRef.current();
        pick(null);
        return;
      }
      if (preview || modalOpen() || event.defaultPrevented || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (isTextField(event.target)) return;
      if (document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
      if (event.key === 'Escape') {
        if (picked === null) return;
        event.preventDefault();
        pick(null);
        return;
      }
      const kind = toolOf(event);
      if (kind === undefined) return;
      // Firefox can be set to search the page as soon as a letter is typed.
      event.preventDefault();
      pick(kind);
    },
    { capture: true },
  );

  return { picked, pick, drawingRef };
}

/** The letter as the layout types it; its place on a layout without Latin letters. */
function toolOf({ key, code }: KeyboardEvent): NewItemKind | undefined {
  const letter = /^[a-z]$/i.test(key) ? key.toUpperCase() : code.replace(/^Key/, '');
  const found = Object.entries(TOOL_KEYS).find(([, shortcut]) => shortcut === letter)?.[0];
  return found === 'TextItem' || found === 'RectangleItem' || found === 'EllipseItem'
    ? found
    : undefined;
}
