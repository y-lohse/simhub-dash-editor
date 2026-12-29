import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Dashboard, Screen, WidgetItem } from '../model/dashboard';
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
import { GuideLines } from './GuideLines';
import { ImagePlaceholders } from './ImagePlaceholders';
import { childHolding, clickTarget, currentContainer, samePaths, toggled } from './item-selection';
import { containerMatrix } from './move-direction';
import { positionMarker } from './position-hint';
import { ResizeHandles } from './ResizeHandles';
import { RotateZones } from './RotateZones';
import { Rulers } from './Rulers';
import { snapReach } from './snap';
import { commonOutline } from './snap-targets';
import { SnapLines } from './SnapLines';
import { PositionMarkers } from './PositionMarkers';
import { itemAtPath } from './problem-item';
import type { Area } from './use-canvas-view';
import { useGuideDrag } from './use-guide-drag';
import type { GuideControl } from './use-guides';
import { platformOf } from './use-history-keys';
import type { ItemMove } from './use-item-move';
import type { ItemResize } from './use-item-resize';
import type { ItemRotate } from './use-item-rotate';
import type { SelectionControl } from './use-item-selection';
import { useMoveKeys } from './use-move-keys';

/** How far the pointer moves before a press is a drag, not a click, in CSS pixels. */
const DRAG_DISTANCE = 4;

interface Props {
  dashboard: Dashboard;
  screen: Screen;
  assets: ScreenAssets<ImageBitmap | HTMLCanvasElement>;
  placement: Placement;
  area: Area;
  guides: GuideControl;
  /** Whether a press pans the canvas instead of selecting. */
  panning: boolean;
  control: SelectionControl;
  move: ItemMove;
  resize: ItemResize;
  rotate: ItemRotate;
  /** Whether formulas hold their items in place. */
  live: boolean;
  /** Whether drags snap, unless Cmd/Ctrl is held. */
  snapping: boolean;
  /** While a layer over this one has the pointer, to place an item or press a button. */
  covered: boolean;
  /** Opens the widget item as drawn, which shows that screen of its file. */
  onOpenWidget: (item: WidgetItem, screenIndex: number) => void;
  /** A double-click on the selected item, which may be a text. */
  onEditText: (path: string) => void;
}

interface Press {
  readonly pointerId: number;
  readonly at: Point;
  /** The item pressed, null for an empty place. */
  readonly hit: string | null;
  /** What a box drawn from here adds to. */
  readonly kept: readonly string[];
  /** With Cmd/Ctrl, which reaches the item itself. */
  readonly deep: boolean;
  readonly shift: boolean;
  /** The dashboard point pressed, which stays right when the canvas zooms or pans meanwhile. */
  readonly from: Point;
  readonly dragged: boolean;
}

/**
 * The layer above the canvas: selects, moves, resizes and turns items, and outlines the selected
 * ones and the one a click would select.
 */
export function SelectionLayer({
  dashboard,
  screen,
  assets,
  placement,
  area,
  guides,
  panning,
  control: { selection, select },
  move,
  resize,
  rotate,
  live,
  snapping,
  covered,
  onOpenWidget,
  onEditText,
}: Props) {
  const base = useMemo(() => baseSize(dashboard), [dashboard]);
  const outlines = useMemo(
    () => (base === null ? [] : itemOutlines(base, screen, assets)),
    [base, screen, assets],
  );
  // What the pointer can reach: it goes through locked items.
  const pickable = useMemo(
    () => outlines.filter(({ path }) => !isLocked(screen.Items ?? [], path)),
    [outlines, screen],
  );
  const paths = selection?.paths ?? [];
  const container = currentContainer(paths);
  const items = screen.Items ?? [];
  const press = useRef<Press | null>(null);
  /** The box being drawn, by two opposite corners in dashboard pixels. */
  const [drawnBox, setDrawnBox] = useState<{ from: Point; to: Point } | null>(null);
  // In CSS pixels, so that what is under a resting pointer follows zooming, panning and live items.
  const [pointer, setPointer] = useState<{ at: Point; deep: boolean } | null>(null);
  const inside = pointer !== null;
  /** The drag's movement in dashboard pixels, before Shift. */
  const moved = useRef<Point>({ x: 0, y: 0 });
  /** Whether what is selected is the copy being dragged. */
  const copying = useRef(false);
  /** A drag is no click, so it starts no double-click either. */
  const lastDragged = useRef(false);
  useMoveKeys(move, paths, outlines, items);
  const drawing = useMemo(
    () => ({
      items: screen.Items ?? [],
      outlines,
      images: assets.images,
      base,
      guides: guides.guides,
    }),
    [screen, outlines, assets, base, guides.guides],
  );
  const itemUnder = (at: Point) => itemAtPoint(pickable, pointerToDashboard(at, placement));
  const targetOf = (hit: string, deep: boolean) => (deep ? hit : clickTarget(container, hit));
  const clickOn = (
    hit: string | null,
    { shiftKey, metaKey, ctrlKey }: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
  ) => {
    if (hit === null) {
      if (!shiftKey) select([]);
      return;
    }
    const target = targetOf(hit, metaKey || ctrlKey);
    select(shiftKey ? toggled(paths, target) : [target]);
  };
  const guideDrag = useGuideDrag(guides, placement, area, panning, (click) => {
    lastDragged.current = false;
    clickOn(itemUnder(click.at), click);
  });
  const { dragging, finish, to: moveTo } = move;
  useEffect(() => finish, [finish]);
  const { scale } = placement;
  const dragTo = useCallback(
    (held: { shiftKey: boolean; altKey: boolean; metaKey: boolean; ctrlKey: boolean }) => {
      const now = moveTo(moved.current, {
        copying: held.altKey,
        oneAxis: held.shiftKey,
        reach: snapReach(snapping, held, scale),
      });
      if (now === null || now.copies === copying.current) return;
      copying.current = now.copies;
      select(now.paths);
    },
    [moveTo, select, snapping, scale],
  );
  // Shift, Alt or Cmd/Ctrl pressed or released during a drag acts without a movement of the pointer.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const pressed = press.current;
      if (!['Shift', 'Alt', 'Control', 'Meta'].includes(event.key)) return;
      if (pressed?.dragged !== true || pressed.hit === null) return;
      event.preventDefault();
      dragTo(event);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, [dragTo]);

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

  /** Whether a handle, a corner or a guide is being dragged. */
  const handled = resize.dragging || rotate.dragging || guideDrag.dragged !== null;
  const hovered =
    pointer === null || covered || panning || dragging || handled || drawnBox !== null
      ? null
      : itemUnder(pointer.at);
  const hoverTarget = pointer === null || hovered === null ? null : targetOf(hovered, pointer.deep);

  const startMove = ({ hit, deep, shift }: Press & { hit: string }) => {
    const held = childHolding(container, hit);
    let dragged = paths;
    // As a click would select it, unless it is selected already.
    if (deep ? !paths.includes(hit) : held === null || !paths.includes(held)) {
      const target = targetOf(hit, deep);
      dragged = shift ? toggled(paths, target) : [target];
      select(dragged);
    }
    const [first] = dragged;
    if (first !== undefined) move.start(dragged, containerMatrix(outlines, items, first), drawing);
  };
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    // A second finger does not take over a drag.
    if (event.button !== 0 || panning || dragging || handled) return;
    // On a Mac, Ctrl + click is a right-click.
    if (event.ctrlKey && platformOf(navigator.userAgent) === 'mac') return;
    lastDragged.current = false;
    copying.current = false;
    const at = pointIn(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = {
      pointerId: event.pointerId,
      at,
      hit: itemUnder(at),
      kept: event.shiftKey ? paths : [],
      deep: event.metaKey || event.ctrlKey,
      shift: event.shiftKey,
      from: pointerToDashboard(at, placement),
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
    // The release went to another window.
    if ((event.buttons & 1) === 0) {
      endPress();
      return;
    }
    press.current = { ...pressed, dragged: true };
    lastDragged.current = true;
    const to = pointerToDashboard(at, placement);
    const { hit, from } = pressed;
    if (hit !== null) {
      if (!pressed.dragged) startMove({ ...pressed, hit });
      moved.current = { x: to.x - from.x, y: to.y - from.y };
      dragTo(event);
      return;
    }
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
    if (!pressed.dragged) clickOn(pressed.hit, event);
  };
  const endPress = () => {
    press.current = null;
    setDrawnBox(null);
    finish();
  };
  // Before the menu opens: it acts on the selection.
  const onContextMenu = (event: React.MouseEvent<HTMLElement>) => {
    if (press.current !== null || handled) {
      event.preventDefault();
      return;
    }
    const at = pointIn(event);
    const point = pointerToDashboard(at, placement);
    // A locked item that is selected keeps the menu to itself, though a click goes through it.
    const onSelected = itemAtPoint(
      outlines.filter(({ path }) => paths.includes(path)),
      point,
    );
    const hit = itemUnder(at);
    if (hit === null) {
      if (onSelected === null) select([]);
      return;
    }
    const held = childHolding(container, hit);
    if (held !== null && paths.includes(held)) return;
    if (onSelected !== null && isLocked(items, onSelected)) return;
    select([targetOf(hit, false)]);
  };
  // Follows the two clicks, which leave one item selected.
  const onDoubleClick = (event: React.MouseEvent<HTMLElement>) => {
    const [selected, ...others] = paths;
    if (panning || lastDragged.current || event.shiftKey) return;
    if (selected === undefined || others.length > 0) return;
    const hit = itemUnder(pointIn(event));
    if (hit === null) return;
    if (hit !== selected) {
      const child = childHolding(selected, hit);
      if (child !== null) select([child]);
      return;
    }
    const item = itemAtPath(screen.Items ?? [], hit);
    if (item?.kind === 'TextItem') onEditText(hit);
    if (item?.kind !== 'WidgetItem') return;
    const shown = shownWidget(item, hit, assets, new Set([screen]));
    if (shown.ok) onOpenWidget(item, shown.screenIndex);
  };

  const box = drawnBox === null ? null : boxBetween(drawnBox.from, drawnBox.to);
  const corner = box === null ? null : dashboardToPointer({ x: box.left, y: box.top }, placement);
  // A hovered item gets its mark too.
  const marked = outlines.flatMap((outline) => {
    const { path, copy } = outline;
    if (copy || !(paths.includes(path) || path === hoverTarget)) return [];
    const marker = positionMarker(items, path, live);
    if (marker === null) return [];
    const points = outlineCorners(outline).map((point) => dashboardToPointer(point, placement));
    return [{ path, corners: points, marker }];
  });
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
      onContextMenu={onContextMenu}
    >
      {/* Under the line that shows a snap to one, and the corners and handles, which win a press. */}
      {guides.visible && (
        <GuideLines
          control={guides}
          drag={guideDrag}
          placement={placement}
          area={area}
          panning={panning}
          covers={(at) => itemUnder(at) !== null}
        />
      )}
      <svg
        aria-hidden
        width="100%"
        height="100%"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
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
        <ImagePlaceholders items={items} outlines={outlines} placement={placement} />
        <SnapLines lines={[...move.lines, ...resize.lines]} placement={placement} />
      </svg>
      <PositionMarkers
        marked={marked}
        pointer={covered || dragging || handled ? null : (pointer?.at ?? null)}
      />
      {/* Before the handles, which win where the two meet. */}
      <RotateZones
        drawing={drawing}
        paths={paths}
        placement={placement}
        rotate={rotate}
        hidden={covered || dragging || resize.dragging || drawnBox !== null}
        panning={panning}
        onClick={(click) => {
          lastDragged.current = false;
          clickOn(itemUnder(click.at), click);
        }}
      />
      <ResizeHandles
        drawing={drawing}
        paths={paths}
        placement={placement}
        resize={resize}
        hidden={covered || dragging || rotate.dragging || drawnBox !== null}
        panning={panning}
        snapping={snapping}
      />
      {guides.visible && (
        <Rulers
          control={guides}
          drag={guideDrag}
          placement={placement}
          area={area}
          selected={commonOutline(outlines, paths)}
        />
      )}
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
