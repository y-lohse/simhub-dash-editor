import { Text } from '@mantine/core';
import { useRef } from 'react';
import type { NumberControl } from './setting-table';

/** Pointer movement in CSS pixels before a press counts as a drag. */
const DRAG_DISTANCE = 3;

interface Props {
  htmlFor: string;
  children: string;
  /** What dragging starts from; null when there is no number to change. */
  value: number | null;
  limits: NumberControl;
  onStart: () => void;
  onDrag: (value: number) => void;
  /** The drag is back at the value it started from. */
  onReturn: () => void;
}

/** A number field's label: dragging it sideways changes the value, one step per pixel. */
export function DragLabel({ htmlFor, children, value, limits, onStart, onDrag, onReturn }: Props) {
  const drag = useRef<{ pointerId: number; x: number; from: number | null } | null>(null);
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
        cursor: value === null ? undefined : 'ew-resize',
        userSelect: 'none',
        touchAction: 'none',
      }}
      onPointerDown={(event) => {
        dragged.current = false;
        if (event.button !== 0 || value === null) return;
        // What is being typed in a field is written before the drag reads the value.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointerId: event.pointerId, x: event.clientX, from: null };
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (current?.pointerId !== event.pointerId || value === null) return;
        const moved = Math.round(event.clientX - current.x);
        if (current.from === null) {
          if (Math.abs(moved) < DRAG_DISTANCE) return;
          current.from = value;
          dragged.current = true;
          onStart();
        }
        const next = Math.min(
          limits.max,
          Math.max(limits.min, current.from + moved * (limits.step ?? 1)),
        );
        if (next === current.from) onReturn();
        else onDrag(Number(next.toPrecision(15)));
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
