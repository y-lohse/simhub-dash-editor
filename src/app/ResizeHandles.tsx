import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { resizeHandles, type Handle } from '../model/resize-items';
import { boxCorners } from '../renderer/geometry';
import {
  dashboardToPointer,
  pointerToDashboard,
  type Placement,
  type Point,
} from './dashboard-point';
import { frameMatrix, type Drawing } from './drawn-items';
import { handlePlaces } from './handle-places';
import { snapReach } from './snap';
import { platformOf } from './use-history-keys';
import type { ItemResize } from './use-item-resize';
import { useResizeKeys } from './use-resize-keys';

/** A handle's side in CSS pixels, whatever the zoom. */
const SIZE = 10;
/** How far the pointer moves before a press on a handle resizes. */
const DRAG_DISTANCE = 3;

interface Props {
  drawing: Drawing;
  paths: readonly string[];
  placement: Placement;
  resize: ItemResize;
  /** While something else is dragged or drawn. */
  hidden: boolean;
  /** Whether a press pans the canvas. */
  panning: boolean;
  /** Whether drags snap, unless Cmd/Ctrl is held. */
  snapping: boolean;
}

interface Press {
  readonly pointerId: number;
  /** The dashboard point pressed. */
  readonly from: Point;
  /** The handles shown during the drag. */
  readonly handles: readonly Handle[];
  readonly cursor: string;
  readonly handle: Handle;
  movement: Point | null;
}

/** The handles that resize the selected items, and what else resizing them listens to. */
export function ResizeHandles({
  drawing,
  paths,
  placement,
  resize,
  hidden,
  panning,
  snapping,
}: Props) {
  const [pressed, setPressed] = useState<Press | null>(null);
  const press = useRef<Press | null>(null);
  useResizeKeys(resize, paths, drawing);
  const { finish, to, dragging } = resize;
  useEffect(() => finish, [finish]);
  const { scale } = placement;
  const dragTo = useCallback(
    (
      movement: Point,
      held: { shiftKey: boolean; altKey: boolean; metaKey: boolean; ctrlKey: boolean },
    ) => {
      const modifiers = { keepRatio: held.shiftKey, fromCentre: held.altKey };
      to(movement, modifiers, snapReach(snapping, held, scale));
    },
    [to, snapping, scale],
  );
  // Shift, Alt or Cmd/Ctrl pressed or released during a drag acts without a movement of the pointer.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!['Shift', 'Alt', 'Control', 'Meta'].includes(event.key)) return;
      const movement = press.current?.movement;
      if (movement == null) return;
      // Releasing Alt alone would open the browser's menu.
      event.preventDefault();
      dragTo(movement, event);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, [dragTo]);

  const plan = hidden || paths.length === 0 ? null : resize.plan(paths, drawing);
  const corners =
    plan === null
      ? null
      : boxCorners(plan.frame.box, frameMatrix(drawing, plan)).map((point) =>
          dashboardToPointer(point, placement),
        );
  const shown = pressed !== null && dragging ? pressed.handles : plan && resizeHandles(plan);
  const places = corners === null || shown === null ? [] : handlePlaces(corners, shown, SIZE);

  const dashboardPoint = (event: PointerEvent<SVGGElement>) => {
    const area = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
    return pointerToDashboard(
      { x: event.clientX - (area?.left ?? 0), y: event.clientY - (area?.top ?? 0) },
      placement,
    );
  };
  const end = () => {
    if (press.current === null) return;
    press.current = null;
    setPressed(null);
    finish();
  };

  return (
    <svg
      width="100%"
      height="100%"
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      {plan !== null && !plan.single && corners !== null && places.length > 0 && (
        <polygon
          data-testid="resize-frame"
          points={corners.map(({ x, y }) => `${String(x)},${String(y)}`).join(' ')}
          fill="none"
          stroke="var(--mantine-color-blue-5)"
          strokeDasharray="4 3"
        />
      )}
      <g
        style={{ cursor: pressed?.cursor }}
        onPointerDown={(event) => {
          if (event.button !== 0 || panning) return;
          // On a Mac, Ctrl + click is a right-click.
          if (event.ctrlKey && platformOf(navigator.userAgent) === 'mac') return;
          event.stopPropagation();
          const name =
            event.target instanceof Element ? event.target.getAttribute('data-handle') : null;
          const place = places.find((candidate) => candidate.name === name);
          if (press.current !== null || place === undefined || shown === null) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const next = {
            pointerId: event.pointerId,
            from: dashboardPoint(event),
            handles: shown,
            cursor: place.cursor,
            handle: place.handle,
            movement: null,
          };
          press.current = next;
          setPressed(next);
        }}
        onPointerMove={(event) => {
          const current = press.current;
          if (current?.pointerId !== event.pointerId) return;
          event.stopPropagation();
          // The release went to another window.
          if ((event.buttons & 1) === 0) {
            end();
            return;
          }
          const at = dashboardPoint(event);
          const movement = { x: at.x - current.from.x, y: at.y - current.from.y };
          const distance = Math.hypot(movement.x, movement.y) * placement.scale;
          if (current.movement === null) {
            if (distance < DRAG_DISTANCE) return;
            // Not on the press: a value typed in a field is written only after it, as it loses focus.
            resize.start(paths, drawing, current.handle);
          }
          current.movement = movement;
          dragTo(movement, event);
        }}
        onPointerUp={(event) => {
          if (press.current?.pointerId !== event.pointerId) return;
          event.stopPropagation();
          end();
        }}
        onLostPointerCapture={(event) => {
          event.stopPropagation();
          end();
        }}
        onDoubleClick={(event) => {
          event.stopPropagation();
        }}
      >
        {places.map(({ name, at, angle, cursor }) => (
          <rect
            key={name}
            data-testid="resize-handle"
            data-handle={name}
            x={at.x - SIZE / 2}
            y={at.y - SIZE / 2}
            width={SIZE}
            height={SIZE}
            transform={`rotate(${String(angle)} ${String(at.x)} ${String(at.y)})`}
            fill="var(--mantine-color-blue-5)"
            stroke="white"
            strokeWidth={1}
            style={{ pointerEvents: panning ? 'none' : 'all', cursor }}
          />
        ))}
      </g>
    </svg>
  );
}
