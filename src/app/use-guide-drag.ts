import { useEffect, useState, type MouseEvent, type PointerEvent } from 'react';
import type { Size } from '../renderer/geometry';
import { pointerToDashboard, type Placement, type Point } from './dashboard-point';
import { newGuide, type Guide } from './guides';
import type { ZoneClick } from './RotateZones';
import { RULER_SIZE } from './ruler-marks';
import { GUIDE_ATTRIBUTE, RULER_ATTRIBUTE, type GuideControl } from './use-guides';
import { platformOf } from './use-history-keys';

/** How far the pointer is from where it was pressed before a guide moves, in CSS pixels. */
const DRAG_DISTANCE = 3;

const GRABBED = `[${GUIDE_ATTRIBUTE}], [${RULER_ATTRIBUTE}]`;

const farFrom = (pressed: Point, at: Point) =>
  Math.hypot(at.x - pressed.x, at.y - pressed.y) >= DRAG_DISTANCE;

interface Drag {
  readonly pointerId: number;
  /** The guide as it was, or a new one where the ruler was pressed. */
  readonly guide: Guide;
  readonly isNew: boolean;
  /** Whether it has moved, also when it is back where it was. */
  readonly dragged: boolean;
  /** In CSS pixels of the canvas area, as `at`. */
  readonly pressed: Point;
  /** How far the guide is from the pointer, in dashboard pixels. */
  readonly offset: number;
  readonly at: Point;
}

export interface GuideDrag {
  /** The guide being dragged as it is shown, and the pointer; null without a drag. */
  readonly dragged: { readonly guide: Guide; readonly pointer: Point } | null;
  /** Whether letting go removes the guide. */
  readonly removing: boolean;
  /** For an element over the whole canvas area that holds the guides or the rulers. */
  readonly handlers: {
    readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
    readonly onLostPointerCapture: (event: PointerEvent<HTMLElement>) => void;
    readonly onContextMenu: (event: MouseEvent<HTMLElement>) => void;
  };
}

/** Dragging guides, and new ones out of the rulers. The dashboard changes when it is let go. */
export function useGuideDrag(
  { guides, put, remove, draggingRef }: GuideControl,
  placement: Placement,
  area: Size,
  /** Whether a press pans the canvas instead. */
  panning: boolean,
  /** A guide was pressed and not dragged: the click is for what lies under it. */
  onClick: (click: ZoneClick) => void,
): GuideDrag {
  const [drag, setDrag] = useState<Drag | null>(null);
  const end = () => {
    draggingRef.current = null;
    setDrag(null);
    // The press gave it the focus, with which Delete would be the guide's.
    const { activeElement } = document;
    if (activeElement instanceof HTMLElement && activeElement.matches(GRABBED)) {
      activeElement.blur();
    }
  };
  useEffect(
    () => () => {
      draggingRef.current = null;
    },
    [draggingRef],
  );

  /** The dragged guide with the pointer `at` this point; null when that removes it. */
  const guideAt = ({ guide, pressed, offset }: Drag, at: Point): Guide | null => {
    if (at.x < 0 || at.y < 0 || at.x > area.width || at.y > area.height) return null;
    if (at[guide.axis] < RULER_SIZE) return null;
    if (!farFrom(pressed, at)) return guide;
    // Adding 0 turns -0 into 0.
    const to = Math.round(pointerToDashboard(at, placement)[guide.axis] + offset) + 0;
    return { ...guide, at: to };
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const { target } = event;
    if (event.button !== 0 || panning || drag !== null || !(target instanceof Element)) return;
    // On a Mac, Ctrl + click is a right-click.
    if (event.ctrlKey && platformOf(navigator.userAgent) === 'mac') return;
    const grabbed = target.closest(GRABBED);
    if (grabbed === null) return;
    event.stopPropagation();
    const pressed = pointIn(event);
    const from = pointerToDashboard(pressed, placement);
    const id = grabbed.getAttribute(GUIDE_ATTRIBUTE);
    const axis = grabbed.getAttribute(RULER_ATTRIBUTE) === 'x' ? 'x' : 'y';
    const guide =
      id === null
        ? newGuide(axis, Math.round(from[axis]))
        : guides.find((candidate) => String(candidate.id) === id);
    if (guide === undefined) return;
    grabbed.setPointerCapture(event.pointerId);
    draggingRef.current = end;
    const offset = id === null ? 0 : guide.at - from[guide.axis];
    const { pointerId } = event;
    setDrag({ pointerId, guide, isNew: id === null, pressed, offset, at: pressed, dragged: false });
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    // Esc or the loss of the pointer may have ended it since the last render, here and below.
    if (drag?.pointerId !== event.pointerId || draggingRef.current === null) return;
    event.stopPropagation();
    // The release went to another window.
    if ((event.buttons & 1) === 0) end();
    else {
      const at = pointIn(event);
      setDrag({ ...drag, at, dragged: drag.dragged || farFrom(drag.pressed, at) });
    }
  };
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (drag?.pointerId !== event.pointerId || draggingRef.current === null) return;
    event.stopPropagation();
    end();
    if (!drag.dragged && !drag.isNew) {
      const { shiftKey, metaKey, ctrlKey } = event;
      onClick({ at: drag.pressed, shiftKey, metaKey, ctrlKey });
      return;
    }
    const dropped = guideAt(drag, pointIn(event));
    if (dropped === null) remove(drag.guide);
    else put(dropped);
  };

  const shown = drag === null ? null : guideAt(drag, drag.at);
  return {
    dragged: drag === null ? null : { guide: shown ?? drag.guide, pointer: drag.at },
    removing: drag !== null && shown === null,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onLostPointerCapture: (event) => {
        event.stopPropagation();
        if (drag?.pointerId === event.pointerId) end();
      },
      onContextMenu: (event) => {
        if (drag === null) return;
        event.preventDefault();
        event.stopPropagation();
      },
    },
  };
}

/** Where the event happened, in CSS pixels from the canvas area's top-left corner. */
export function pointIn({ currentTarget, clientX, clientY }: MouseEvent<HTMLElement>): Point {
  const { left, top } = currentTarget.getBoundingClientRect();
  return { x: clientX - left, y: clientY - top };
}
