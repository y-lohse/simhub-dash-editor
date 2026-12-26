import { Text } from '@mantine/core';
import { useRef } from 'react';

/** Pointer movement in CSS pixels before a press counts as a drag. */
const DRAG_DISTANCE = 3;

interface Props {
  htmlFor: string;
  children: string;
  /** Whether there is a number to change. */
  draggable: boolean;
  /** How much one pixel changes the value. */
  step: number;
  onStart: () => void;
  /** How much to add to the value from the start of the drag; 0 back where it started. */
  onDrag: (by: number) => void;
}

/** A number field's label: dragging it sideways changes the value, one step per pixel. */
export function DragLabel({ htmlFor, children, draggable, step, onStart, onDrag }: Props) {
  const drag = useRef<{ pointerId: number; x: number; started: boolean } | null>(null);
  const dragged = useRef(false);
  const end = () => {
    drag.current = null;
  };

  return (
    <Text
      component="label"
      htmlFor={htmlFor}
      size="xs"
      style={{
        cursor: draggable ? 'ew-resize' : undefined,
        userSelect: 'none',
        touchAction: 'none',
      }}
      onPointerDown={(event) => {
        dragged.current = false;
        if (event.button !== 0 || !draggable) return;
        // What is being typed in a field is written before the drag reads the value.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointerId: event.pointerId, x: event.clientX, started: false };
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (current?.pointerId !== event.pointerId || !draggable) return;
        const moved = Math.round(event.clientX - current.x);
        if (!current.started) {
          if (Math.abs(moved) < DRAG_DISTANCE) return;
          current.started = true;
          dragged.current = true;
          onStart();
        }
        onDrag(moved * step);
      }}
      onPointerUp={end}
      onLostPointerCapture={end}
      onClick={(event) => {
        // A drag is not a click into the field.
        if (dragged.current) event.preventDefault();
      }}
    >
      {children}
    </Text>
  );
}
