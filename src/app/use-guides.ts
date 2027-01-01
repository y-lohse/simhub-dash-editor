import { useLocalStorage } from '@mantine/hooks';
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import { pointerToDashboard } from './dashboard-point';
import {
  deleteAllGuides,
  guidesOf,
  newGuide,
  withGridGuides,
  withGuide,
  withoutGuide,
  type Guide,
  type Guides,
} from './guides';
import { modalOpen } from './modal-open';
import type { GuideEdit } from './open-document';
import { isTextField } from './text-field';
import type { CanvasView } from './use-canvas-view';
import { useKeyDown } from './use-key-down';
import { usePointerHeld } from './use-pointer-held';

/** Marks the element of a guide, by its id, and of a ruler, by the axis of the guides it gives. */
export const GUIDE_ATTRIBUTE = 'data-guide';
export const RULER_ATTRIBUTE = 'data-ruler';

/** A guide whose position is typed, and where along it the field is, in CSS pixels of the area. */
export interface TypedGuide {
  readonly guide: Guide;
  readonly along: number;
}

export interface GuideControl {
  /** Whether the rulers and the guides are shown. */
  readonly visible: boolean;
  readonly setVisible: (visible: boolean) => void;
  readonly locked: boolean;
  readonly setLocked: (locked: boolean) => void;
  readonly hasGuides: boolean;
  readonly deleteAll: () => void;
  /** The shown screen's guides, none while they are hidden. */
  readonly guides: readonly Guide[];
  /** The lines to draw: `guides`, or what the grid being typed would make of them. */
  readonly lines: readonly Guide[];
  readonly grid: GridControl;
  /** Moves the guide with that id, or adds the guide. */
  readonly put: (guide: Guide) => void;
  readonly remove: (guide: Guide) => void;
  readonly typed: TypedGuide | null;
  readonly type: (typed: TypedGuide | null) => void;
  /** The guide to give the focus to, for the keyboard; another object each time. */
  readonly focused: { readonly id: number } | null;
  readonly focus: (guide: Guide) => void;
  /** Set while a guide is dragged, to what puts it back. */
  readonly draggingRef: RefObject<(() => void) | null>;
}

/** The guides of a grid and whether they take the place of the screen's. */
export interface Grid {
  readonly guides: readonly Guide[];
  readonly replace: boolean;
}

/** The dialog that makes guides from a grid, for the shown screen. */
export interface GridControl {
  readonly opened: boolean;
  readonly open: () => void;
  readonly close: () => void;
  /** Shows what `create` would give; null shows the screen's guides. Nothing is changed. */
  readonly preview: (grid: Grid | null) => void;
  readonly create: (grid: Grid) => void;
}

const NONE: readonly Guide[] = [];

/**
 * The guides of the shown screen and their keys. Call it before the other hooks that read keys:
 * while a guide is dragged it keeps every key from them, and Delete on a guide from the items.
 */
export function useGuides(
  all: Guides,
  /** The shown screen's identity. */
  screen: string,
  { placement, area }: CanvasView,
  onEdit: (edit: GuideEdit) => void,
): GuideControl {
  const [visible, setVisible] = useLocalStorage({
    // As for the Snap switch.
    key: 'simhub-dash-editor.guides',
    defaultValue: true,
    getInitialValueInEffect: false,
  });
  const [locked, setLocked] = useLocalStorage({
    key: 'simhub-dash-editor.guides-locked',
    defaultValue: false,
    getInitialValueInEffect: false,
  });
  const [typing, setTyping] = useState<{ screen: string; typed: TypedGuide } | null>(null);
  const [focused, setFocused] = useState<{ id: number } | null>(null);
  const [gridOf, setGridOf] = useState<{ screen: string; preview: Grid | null } | null>(null);
  // The live screen choice can leave the screen under the dialog, which was for that one.
  if (gridOf !== null && gridOf.screen !== screen) setGridOf(null);
  const draggingRef = useRef<(() => void) | null>(null);
  const pressed = usePointerHeld();
  const present = guidesOf(all, screen);
  const guides = visible ? present : NONE;
  const hasGuides = present.length > 0;
  const deleteAll = useCallback(() => {
    onEdit(deleteAllGuides(screen));
  }, [onEdit, screen]);

  const put = useCallback(
    (guide: Guide) => {
      onEdit((current) => withGuide(current, screen, guide));
    },
    [onEdit, screen],
  );
  const remove = useCallback(
    ({ id }: Guide) => {
      onEdit((current) => withoutGuide(current, screen, id));
    },
    [onEdit, screen],
  );
  const type = useCallback(
    (typed: TypedGuide | null) => {
      setTyping(typed && { screen, typed });
    },
    [screen],
  );
  const focus = useCallback(({ id }: Guide) => {
    setFocused({ id });
  }, []);

  /** Whether a key on a guide or on a ruler was for it. */
  const pressedOn = (key: string, target: Element): boolean => {
    const id = target.getAttribute(GUIDE_ATTRIBUTE);
    const guide = guides.find((candidate) => String(candidate.id) === id);
    const axis = guide?.axis ?? target.getAttribute(RULER_ATTRIBUTE);
    if (axis !== 'x' && axis !== 'y') return false;
    if (key === 'Enter') {
      if (placement === null || area === null) return false;
      const middle = { x: area.width / 2, y: area.height / 2 };
      const at = Math.round(pointerToDashboard(middle, placement)[axis]);
      type({ guide: guide ?? newGuide(axis, at), along: axis === 'x' ? middle.y : middle.x });
      return true;
    }
    if (guide === undefined) return false;
    if (key === 'Delete' || key === 'Backspace') remove(guide);
    else if (key === 'Escape' && target instanceof HTMLElement) target.blur();
    else return false;
    return true;
  };

  useKeyDown(
    (event) => {
      const eat = () => {
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      if (draggingRef.current !== null) {
        eat();
        if (event.key === 'Escape') draggingRef.current();
        return;
      }
      if (pressed.current || event.repeat || isTextField(event.target)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (modalOpen() || document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
      if (event.shiftKey) {
        if (!isR(event)) return;
        eat();
        setVisible(!visible);
      } else if (event.target instanceof Element && pressedOn(event.key, event.target)) {
        eat();
      }
    },
    { capture: true },
  );

  const typed = visible && typing?.screen === screen ? typing.typed : null;

  const typedGrid = gridOf?.preview ?? null;
  const lines = useMemo(
    () =>
      typedGrid === null
        ? guides
        : guidesOf(withGridGuides(all, screen, typedGrid.guides, typedGrid.replace), screen),
    [all, screen, guides, typedGrid],
  );
  const opened = gridOf !== null;
  const grid = useMemo(
    (): GridControl => ({
      opened,
      open: () => {
        setVisible(true);
        setGridOf({ screen, preview: null });
      },
      close: () => {
        setGridOf(null);
      },
      preview: (next) => {
        setGridOf({ screen, preview: next });
      },
      create: ({ guides: made, replace }) => {
        onEdit((current) => withGridGuides(current, screen, made, replace));
        setGridOf(null);
      },
    }),
    [opened, screen, onEdit, setVisible],
  );

  return useMemo(
    () => ({
      visible,
      setVisible,
      locked,
      setLocked,
      hasGuides,
      deleteAll,
      guides,
      lines,
      grid,
      put,
      remove,
      typed,
      type,
      focused,
      focus,
      draggingRef,
    }),
    [
      visible,
      setVisible,
      locked,
      setLocked,
      hasGuides,
      deleteAll,
      guides,
      lines,
      grid,
      put,
      remove,
      typed,
      type,
      focused,
      focus,
    ],
  );
}

/** The letter as the layout types it; its place on a layout without Latin letters. */
function isR({ key, code }: KeyboardEvent): boolean {
  return /^[a-z]$/i.test(key) ? key.toLowerCase() === 'r' : code === 'KeyR';
}
