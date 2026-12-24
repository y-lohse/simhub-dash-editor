import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Dashboard, Screen } from '../model/dashboard';
import { isLocked } from '../model/item-lock';
import type { Box, Point } from '../renderer/geometry';
import {
  itemAtPoint,
  itemOutlines,
  itemsTouching,
  outlineCorners,
  type ItemOutline,
} from '../renderer/item-outlines';
import { baseSize, shownWidget, type ScreenAssets } from '../renderer/render-screen';
import { dashboardToPointer, pointerToDashboard, type Placement } from './dashboard-point';
import { childHolding, clickTarget, currentContainer, samePaths, toggled } from './item-selection';
import { itemAtPath } from './problem-item';
import type { SelectionControl } from './use-item-selection';

/** How far the pointer moves before a press is a drag, not a click, in CSS pixels. */
const DRAG_DISTANCE = 4;

interface Props {
  dashboard: Dashboard;
  screen: Screen;
  assets: ScreenAssets<ImageBitmap | HTMLCanvasElement>;
  placement: Placement;
  /** Whether a press pans the canvas instead of selecting. */
  panning: boolean;
  control: SelectionControl;
  onOpenWidget: (fileName: string, screenIndex: number) => void;
}

interface Press {
  readonly pointerId: number;
  readonly at: Point;
  /** The item pressed, null for an empty place. */
  readonly hit: string | null;
  /** What a box drawn from here adds to. */
  readonly kept: readonly string[];
  readonly dragged: boolean;
}

/**
 * The layer above the canvas: selects items with the pointer, and outlines the selected ones and
 * the one a click would select.
 */
export function SelectionLayer({
  dashboard,
  screen,
  assets,
  placement,
  panning,
  control: { selection, select },
  onOpenWidget,
}: Props) {
  const outlines = useMemo(() => {
    const base = baseSize(dashboard);
    return base === null ? [] : itemOutlines(base, screen, assets);
  }, [dashboard, screen, assets]);
  // What the pointer can reach: it goes through locked items.
  const pickable = useMemo(
    () => outlines.filter(({ path }) => !isLocked(screen.Items ?? [], path)),
    [outlines, screen],
  );
  const paths = selection?.paths ?? [];
  const container = currentContainer(paths);
  const press = useRef<Press | null>(null);
  /** The box being drawn, by two opposite corners in dashboard pixels. */
  const [drawnBox, setDrawnBox] = useState<{ from: Point; to: Point } | null>(null);
  // In CSS pixels, so that what is under a resting pointer follows zooming, panning and live items.
  const [pointer, setPointer] = useState<{ at: Point; deep: boolean } | null>(null);
  const inside = pointer !== null;

  // Pressing or releasing the key changes what a click would select, without moving the pointer.
  useEffect(() => {
    if (!inside) return;
    const onKey = (event: KeyboardEvent) => {
      const deep = event.metaKey || event.ctrlKey;
      setPointer((previous) =>
        previous === null || previous.deep === deep ? previous : { ...previous, deep },
      );
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, [inside]);

  const itemUnder = (at: Point) => itemAtPoint(pickable, pointerToDashboard(at, placement));
  const targetOf = (hit: string, deep: boolean) => (deep ? hit : clickTarget(container, hit));

  const hovered = pointer === null || panning || drawnBox !== null ? null : itemUnder(pointer.at);
  const hoverTarget = pointer === null || hovered === null ? null : targetOf(hovered, pointer.deep);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || panning) return;
    const at = pointIn(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = {
      pointerId: event.pointerId,
      at,
      hit: itemUnder(at),
      kept: event.shiftKey ? paths : [],
      dragged: false,
    };
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const at = pointIn(event);
    setPointer({ at, deep: event.metaKey || event.ctrlKey });
    const pressed = press.current;
    if (pressed?.pointerId !== event.pointerId) return;
    if (!pressed.dragged && Math.hypot(at.x - pressed.at.x, at.y - pressed.at.y) < DRAG_DISTANCE) {
      return;
    }
    press.current = { ...pressed, dragged: true };
    if (pressed.hit !== null) return;
    const from = drawnBox?.from ?? pointerToDashboard(pressed.at, placement);
    const to = pointerToDashboard(at, placement);
    setDrawnBox({ from, to });
    const level = currentContainer(pressed.kept);
    const touched = itemsTouching(pickable, boxBetween(from, to))
      .map((path) => childHolding(level, path))
      .filter((path) => path !== null);
    const next = [...new Set([...pressed.kept, ...touched])];
    if (!samePaths(next, paths)) select(next);
  };
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const pressed = press.current;
    if (pressed?.pointerId !== event.pointerId) return;
    endPress();
    if (pressed.dragged) return;
    if (pressed.hit === null) {
      if (!event.shiftKey) select([]);
      return;
    }
    const target = targetOf(pressed.hit, event.metaKey || event.ctrlKey);
    select(event.shiftKey ? toggled(paths, target) : [target]);
  };
  const endPress = () => {
    press.current = null;
    setDrawnBox(null);
  };
  // Follows the two clicks, which leave one item selected.
  const onDoubleClick = (event: React.MouseEvent<HTMLElement>) => {
    const [selected, ...others] = paths;
    if (panning || event.shiftKey || selected === undefined || others.length > 0) return;
    const hit = itemUnder(pointIn(event));
    if (hit === null) return;
    if (hit !== selected) {
      const child = childHolding(selected, hit);
      if (child !== null) select([child]);
      return;
    }
    const item = itemAtPath(screen.Items ?? [], hit);
    if (item?.kind !== 'WidgetItem' || item.props.FileName === undefined) return;
    const shown = shownWidget(item, hit, assets, new Set([screen]));
    if (shown.ok) onOpenWidget(item.props.FileName, shown.screenIndex);
  };

  const box = drawnBox === null ? null : boxBetween(drawnBox.from, drawnBox.to);
  const corner = box === null ? null : dashboardToPointer({ x: box.left, y: box.top }, placement);
  return (
    <div
      data-testid="selection-layer"
      style={{ position: 'absolute', inset: 0, userSelect: 'none' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onLostPointerCapture={endPress}
      onPointerLeave={() => {
        setPointer(null);
      }}
      onDoubleClick={onDoubleClick}
    >
      <svg
        aria-hidden
        width="100%"
        height="100%"
        style={{ display: 'block', pointerEvents: 'none' }}
        fill="none"
        stroke="var(--mantine-color-blue-5)"
      >
        {outlines
          .filter(({ copy, path }) => !copy && paths.includes(path))
          .map((outline) => (
            <Outline key={outline.path} outline={outline} placement={placement} width={2} />
          ))}
        {outlines
          .filter(({ copy, path }) => !copy && path === hoverTarget && !paths.includes(path))
          .map((outline) => (
            <Outline key="hovered" outline={outline} placement={placement} width={1} />
          ))}
        {box !== null && corner !== null && (
          <rect
            data-testid="selection-box"
            x={corner.x}
            y={corner.y}
            width={box.width * placement.scale}
            height={box.height * placement.scale}
            fill="var(--mantine-color-blue-5)"
            fillOpacity={0.15}
          />
        )}
      </svg>
    </div>
  );
}

function Outline({
  outline,
  placement,
  width,
}: {
  outline: ItemOutline;
  placement: Placement;
  /** 2 for a selected item, 1 for the hovered one. */
  width: 1 | 2;
}) {
  const corners = outlineCorners(outline).map((point) => dashboardToPointer(point, placement));
  return (
    <polygon
      data-testid={width === 2 ? 'selected-outline' : 'hover-outline'}
      data-path={outline.path}
      points={corners.map(({ x, y }) => `${String(x)},${String(y)}`).join(' ')}
      strokeWidth={width}
      strokeDasharray={outline.hidden ? '6 4' : undefined}
    />
  );
}

/** Where the event happened, in CSS pixels from the layer's top-left corner. */
function pointIn({
  currentTarget,
  clientX,
  clientY,
}: {
  currentTarget: HTMLElement;
  clientX: number;
  clientY: number;
}): Point {
  const { left, top } = currentTarget.getBoundingClientRect();
  return { x: clientX - left, y: clientY - top };
}

function boxBetween(a: Point, b: Point): Box {
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}
