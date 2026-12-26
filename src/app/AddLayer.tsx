import { useEffect, useMemo, useState, type PointerEvent, type RefObject } from 'react';
import type { Dashboard, Screen } from '../model/dashboard';
import { NEW_ITEMS, type NewItemKind } from '../model/new-items';
import { boxCorners, type Box } from '../renderer/geometry';
import { itemOutlines } from '../renderer/item-outlines';
import { baseSize, type ScreenAssets } from '../renderer/render-screen';
import { addTarget, type AddTarget } from './add-target';
import {
  dashboardToPointer,
  pointerToDashboard,
  type Placement,
  type Point,
} from './dashboard-point';
import { clickedBox, drawnBox } from './draw-box';
import type { Guide } from './guides';
import { snapReach, type SnapTargets } from './snap';
import { snapTargets } from './snap-targets';
import { SnapLines } from './SnapLines';
import { platformOf } from './use-history-keys';

/** How far the pointer moves before a press draws the item's size, in CSS pixels. */
const DRAG_DISTANCE = 4;

interface Props {
  dashboard: Dashboard;
  screen: Screen;
  assets: ScreenAssets<ImageBitmap | HTMLCanvasElement>;
  placement: Placement;
  /** Whether a press pans the canvas instead. */
  panning: boolean;
  kind: NewItemKind;
  selected: readonly string[];
  /** The guides shown. */
  guides: readonly Guide[];
  snapping: boolean;
  /** Set while an item is being drawn, to what drops it. */
  drawingRef: RefObject<(() => void) | null>;
  /** `box` is in the coordinates of the target's container; `drawn` when the user chose its size. */
  onPlace: (kind: NewItemKind, target: AddTarget, box: Box, drawn: boolean) => void;
}

interface Keys {
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

interface Drag {
  readonly pointerId: number;
  /** Where the press was, in CSS pixels of the layer. */
  readonly pressed: Point;
  /** The dashboard point pressed, which stays right when the canvas zooms or pans meanwhile. */
  readonly from: Point;
  readonly target: AddTarget;
  readonly targets: SnapTargets;
  readonly at: Point;
  readonly keys: Keys;
}

/** The layer over the canvas while an item is being placed: a click places it, a drag draws it. */
export function AddLayer({
  dashboard,
  screen,
  assets,
  placement,
  panning,
  kind,
  selected,
  guides,
  snapping,
  drawingRef,
  onPlace,
}: Props) {
  const base = useMemo(() => baseSize(dashboard), [dashboard]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragging = drag !== null;

  const end = () => {
    drawingRef.current = null;
    setDrag(null);
  };
  useEffect(
    () => () => {
      drawingRef.current = null;
    },
    [drawingRef],
  );
  // A modifier pressed or released acts without a movement of the pointer.
  useEffect(() => {
    if (!dragging) return;
    const onKey = ({ key, shiftKey, ctrlKey, metaKey }: KeyboardEvent) => {
      if (!['Shift', 'Control', 'Meta'].includes(key)) return;
      setDrag((current) => current && { ...current, keys: { shiftKey, ctrlKey, metaKey } });
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, [dragging]);

  /** The box drawn up to `at`; null while the pointer has not left the place pressed. */
  const drawnTo = ({ pressed, from, target, targets }: Drag, at: Point, keys: Keys) =>
    Math.hypot(at.x - pressed.x, at.y - pressed.y) < DRAG_DISTANCE
      ? null
      : drawnBox(target.matrix, from, pointerToDashboard(at, placement), {
          square: keys.shiftKey,
          reach: snapReach(snapping, keys, placement.scale),
          targets,
        });

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || panning || drag !== null || base === null) return;
    // On a Mac, Ctrl + click is a right-click.
    if (event.ctrlKey && platformOf(navigator.userAgent) === 'mac') return;
    const outlines = itemOutlines(base, screen, assets);
    const at = pointIn(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = end;
    setDrag({
      pointerId: event.pointerId,
      pressed: at,
      from: pointerToDashboard(at, placement),
      target: addTarget(screen.Items ?? [], selected, outlines),
      targets: snapTargets(outlines, base, [], guides),
      at,
      keys: event,
    });
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (drag?.pointerId !== event.pointerId) return;
    // The release went to another window.
    if ((event.buttons & 1) === 0) {
      end();
      return;
    }
    const { shiftKey, ctrlKey, metaKey } = event;
    setDrag({ ...drag, at: pointIn(event), keys: { shiftKey, ctrlKey, metaKey } });
  };
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    // Esc may have dropped it since the last render.
    if (drag?.pointerId !== event.pointerId || drawingRef.current === null) return;
    end();
    const drawn = drawnTo(drag, pointIn(event), event);
    const { target, from } = drag;
    const box = drawn?.box ?? clickedBox(NEW_ITEMS[kind].size, from, target.matrix);
    onPlace(kind, target, box, drawn !== null);
  };

  const shown = drag === null ? null : drawnTo(drag, drag.at, drag.keys);
  return (
    <div
      data-testid="add-layer"
      style={{
        position: 'absolute',
        inset: 0,
        userSelect: 'none',
        cursor: panning ? 'inherit' : 'crosshair',
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onLostPointerCapture={end}
      // No menu while placing.
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <svg
        aria-hidden
        width="100%"
        height="100%"
        style={{ display: 'block', pointerEvents: 'none' }}
        fill="none"
        stroke="var(--mantine-color-blue-5)"
      >
        {drag !== null && shown !== null && (
          <polygon
            data-testid="drawn-item"
            points={boxCorners(shown.box, drag.target.matrix)
              .map((corner) => dashboardToPointer(corner, placement))
              .map(({ x, y }) => `${String(x)},${String(y)}`)
              .join(' ')}
          />
        )}
        <SnapLines lines={shown?.lines ?? []} placement={placement} />
      </svg>
    </div>
  );
}

/** Where the event happened, in CSS pixels from the layer's top-left corner. */
function pointIn({ currentTarget, clientX, clientY }: PointerEvent<HTMLElement>): Point {
  const { left, top } = currentTarget.getBoundingClientRect();
  return { x: clientX - left, y: clientY - top };
}
