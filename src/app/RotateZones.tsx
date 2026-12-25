import { Paper, Portal, Text } from '@mantine/core';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { outlineCorners } from '../renderer/item-outlines';
import {
  dashboardToPointer,
  pointerToDashboard,
  type Placement,
  type Point,
} from './dashboard-point';
import type { Drawing } from './drawn-items';
import { rotateZones } from './rotate-zones';
import { platformOf } from './use-history-keys';
import type { ItemRotate } from './use-item-rotate';

/** How far the pointer moves before a press in a zone turns the item, in CSS pixels. */
const DRAG_DISTANCE = 3;
/** The angle's room, and how far it is from the pointer, in CSS pixels. */
const LABEL = { width: 64, height: 26, gap: 16 };

/** A click that turned nothing, which counts for what lies under the zone. */
export interface ZoneClick {
  /** In CSS pixels from the canvas area's top-left corner. */
  readonly at: Point;
  readonly shiftKey: boolean;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
}

interface Props {
  drawing: Drawing;
  paths: readonly string[];
  placement: Placement;
  rotate: ItemRotate;
  /** While something else is dragged or drawn. */
  hidden: boolean;
  /** Whether a press pans the canvas. */
  panning: boolean;
  onClick: (click: ZoneClick) => void;
}

interface Press {
  readonly pointerId: number;
  readonly path: string;
  /** The corner pressed. */
  readonly name: string;
  /** In CSS pixels of the canvas area. */
  readonly at: Point;
  dragged: boolean;
}

/** The zones outside the selected item's corners that turn it, and the angle while it turns. */
export function RotateZones({
  drawing,
  paths,
  placement,
  rotate,
  hidden,
  panning,
  onClick,
}: Props) {
  const press = useRef<Press | null>(null);
  /** The corner being dragged, and the pointer in the window. */
  const [drag, setDrag] = useState<{ name: string; pointer: Point } | null>(null);
  /** The dashboard point of the pointer during the drag. */
  const movement = useRef<Point | null>(null);
  const { finish, to, dragging, angle } = rotate;
  useEffect(() => finish, [finish]);
  // Shift pressed or released during a drag acts without a movement of the pointer.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Shift' && movement.current !== null) to(movement.current, event.shiftKey);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, [to]);

  const [path, ...others] = paths;
  const outline =
    hidden || path === undefined || others.length > 0 || !rotate.offered(path)
      ? undefined
      : drawing.outlines.find(
          (candidate) => !candidate.copy && !candidate.layer && candidate.path === path,
        );
  const zones =
    outline === undefined || !(outline.box.width > 0 && outline.box.height > 0)
      ? []
      : rotateZones(outlineCorners(outline).map((point) => dashboardToPointer(point, placement)));

  const areaPoint = (event: PointerEvent<SVGGElement>) => {
    const area = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
    return { x: event.clientX - (area?.left ?? 0), y: event.clientY - (area?.top ?? 0) };
  };
  const end = () => {
    press.current = null;
    movement.current = null;
    setDrag(null);
    finish();
  };
  const cursor = zones.find((zone) => zone.name === drag?.name)?.cursor;

  return (
    <>
      <svg
        width="100%"
        height="100%"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        {/* Always there: an element that is gone would not say that it lost the pointer. */}
        <g
          style={{ cursor }}
          onPointerDown={(event) => {
            if (event.button !== 0 || panning || press.current !== null) return;
            // On a Mac, Ctrl + click is a right-click.
            if (event.ctrlKey && platformOf(navigator.userAgent) === 'mac') return;
            const name =
              event.target instanceof Element ? event.target.getAttribute('data-corner') : null;
            if (name === null || path === undefined) return;
            event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            press.current = {
              pointerId: event.pointerId,
              path,
              name,
              at: areaPoint(event),
              dragged: false,
            };
          }}
          onPointerMove={(event) => {
            const current = press.current;
            if (current?.pointerId !== event.pointerId) return;
            event.stopPropagation();
            const at = areaPoint(event);
            if (
              !current.dragged &&
              Math.hypot(at.x - current.at.x, at.y - current.at.y) < DRAG_DISTANCE
            ) {
              return;
            }
            // The release went to another window.
            if ((event.buttons & 1) === 0) {
              end();
              return;
            }
            if (!current.dragged) {
              current.dragged = true;
              // Not on the press: a value typed in a field is written only after it.
              rotate.start(current.path, drawing, pointerToDashboard(current.at, placement));
            }
            movement.current = pointerToDashboard(at, placement);
            to(movement.current, event.shiftKey);
            setDrag({ name: current.name, pointer: { x: event.clientX, y: event.clientY } });
          }}
          onPointerUp={(event) => {
            const current = press.current;
            if (current?.pointerId !== event.pointerId) return;
            event.stopPropagation();
            end();
            if (!current.dragged) {
              const { shiftKey, metaKey, ctrlKey } = event;
              onClick({ at: current.at, shiftKey, metaKey, ctrlKey });
            }
          }}
          onLostPointerCapture={(event) => {
            event.stopPropagation();
            if (press.current !== null) end();
          }}
        >
          {zones.map((zone) => (
            <polygon
              key={zone.name}
              data-testid="rotate-zone"
              data-corner={zone.name}
              points={zone.points.map(({ x, y }) => `${String(x)},${String(y)}`).join(' ')}
              fill="transparent"
              style={{
                pointerEvents: panning ? 'none' : 'all',
                cursor: drag === null ? zone.cursor : cursor,
              }}
            />
          ))}
        </g>
      </svg>
      {dragging && angle !== null && drag !== null && (
        <AngleLabel at={drag.pointer} angle={angle} />
      )}
    </>
  );
}

/** Next to the pointer, on its other side where the window ends. */
function AngleLabel({ at, angle }: { at: Point; angle: number }) {
  const place = (from: number, size: number, limit: number) => {
    const after = from + LABEL.gap;
    const start = after + size > limit ? from - LABEL.gap - size : after;
    return Math.max(0, Math.min(start, limit - size));
  };
  return (
    <Portal>
      <Paper
        data-testid="rotate-angle"
        shadow="md"
        withBorder
        pos="fixed"
        left={place(at.x, LABEL.width, window.innerWidth)}
        top={place(at.y, LABEL.height, window.innerHeight)}
        w={LABEL.width}
        h={LABEL.height}
        ta="center"
        style={{ zIndex: 1000, pointerEvents: 'none' }}
      >
        <Text size="sm" lh={`${String(LABEL.height - 2)}px`}>
          {angle}°
        </Text>
      </Paper>
    </Portal>
  );
}
