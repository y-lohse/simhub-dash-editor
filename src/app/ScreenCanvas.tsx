import { useEffect, useMemo, useRef, useState } from 'react';
import { itemAtPath } from '../model/containers';
import type { Dashboard, Screen, WidgetItem } from '../model/dashboard';
import { updateScreenItem } from '../model/edit-dashboard';
import { withSetting } from '../model/item-settings';
import { drawScreen } from '../renderer/draw-screen';
import { newPictureMemory } from '../renderer/picture-memory';
import { baseSize, type ScreenAssets } from '../renderer/render-screen';
import { visiblePart } from './canvas-view';
import type { Box } from '../renderer/geometry';
import type { NewItemKind } from '../model/new-items';
import { AddLayer } from './AddLayer';
import type { AddTarget } from './add-target';
import { ButtonPressLayer } from './ButtonPressLayer';
import { SelectionLayer } from './SelectionLayer';
import { TextEditor } from './TextEditor';
import type { ButtonTries } from './use-button-tries';
import { useCanvasGestures } from './use-canvas-gestures';
import type { CanvasView } from './use-canvas-view';
import type { GuideControl } from './use-guides';
import type { ItemMove } from './use-item-move';
import type { ItemResize } from './use-item-resize';
import type { ItemRotate } from './use-item-rotate';
import type { SelectionControl } from './use-item-selection';
import type { TextEdit } from './use-text-edit';
import type { Tool } from './use-tool';

interface Props {
  dashboard: Dashboard;
  screen: Screen;
  assets: ScreenAssets<ImageBitmap | HTMLCanvasElement>;
  view: CanvasView;
  selection: SelectionControl;
  move: ItemMove;
  resize: ItemResize;
  rotate: ItemRotate;
  textEdit: TextEdit;
  tool: Tool;
  buttons: ButtonTries;
  guides: GuideControl;
  onPlace: (kind: NewItemKind, target: AddTarget, box: Box, drawn: boolean) => void;
  /** Whether `screen` is computed, not as the file writes it. */
  live: boolean;
  /** Whether drags snap. */
  snapping: boolean;
  /** Opens the widget item as drawn, which shows that screen of its file. */
  onOpenWidget: (item: WidgetItem, screenIndex: number) => void;
  /** What the renderer could not draw, after each draw; empty once unmounted. Must be stable. */
  onWarnings: (warnings: readonly string[]) => void;
}

/**
 * The screen as `view` places it in its container, clipped at the screen's edges. The canvas
 * covers only the part in view. Draws only when a prop or the placement changes.
 */
export function ScreenCanvas({
  dashboard,
  screen,
  assets,
  view,
  selection,
  move,
  resize,
  rotate,
  textEdit,
  tool,
  buttons,
  guides,
  onPlace,
  live,
  snapping,
  onOpenWidget,
  onWarnings,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { placement, area, setArea } = view;
  const cursor = useCanvasGestures(containerRef, view);
  // Static mode draws what the file writes, in which nothing is pressed.
  const pressed = live && buttons.pressed.size > 0 ? buttons.pressed : undefined;

  useEffect(
    () => () => {
      onWarnings([]);
    },
    [onWarnings],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    const measure = () => {
      setArea({
        width: container.clientWidth,
        height: container.clientHeight,
        devicePixelRatio: window.devicePixelRatio,
      });
    };
    // Measuring waits for the next frame: a draw caused by the observer's callback makes the
    // browser report a ResizeObserver loop.
    let frame = 0;
    const scheduleMeasure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    // The observer fires once right away, then on every size change; window resizes also cover
    // zoom and devicePixelRatio changes.
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(container);
    window.addEventListener('resize', scheduleMeasure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [setArea]);

  // The field over it shows the text being typed.
  const editedPath = textEdit.editing?.path;
  const drawn = useMemo(
    () =>
      // A live frame may be of a version that does not have the item yet.
      editedPath === undefined || itemAtPath(screen.Items ?? [], editedPath)?.kind !== 'TextItem'
        ? screen
        : updateScreenItem(screen, editedPath, (item) => withSetting(item, 'Text', '')),
    [screen, editedPath],
  );

  const [pictures] = useState(() => newPictureMemory<ImageBitmap | HTMLCanvasElement>());
  const shown = useMemo(
    () => ({ ...assets, pictures, ...(pressed === undefined ? {} : { pressed }) }),
    [assets, pictures, pressed],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null || area === null) return;
    const base = baseSize(dashboard);
    if (base === null || placement === null) {
      onWarnings(drawScreen(canvas, dashboard, drawn, shown, 0).warnings);
      return;
    }
    const { pixelRatio, drawing, css } = visiblePart(placement, base, area, area.devicePixelRatio);
    canvas.style.left = `${String(css.left)}px`;
    canvas.style.top = `${String(css.top)}px`;
    canvas.style.width = `${String(css.width)}px`;
    canvas.style.height = `${String(css.height)}px`;
    onWarnings(drawScreen(canvas, dashboard, drawn, shown, pixelRatio, drawing).warnings);
  }, [dashboard, drawn, shown, placement, area, onWarnings]);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'absolute',
        inset: 0,
        // Not `hidden`, which the browser scrolls to show a caret near the edge.
        overflow: 'clip',
        // The rulers' z-index counts in here only: notices and the floating bar lie over them.
        isolation: 'isolate',
        touchAction: 'none',
        cursor,
      }}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Screen preview"
        style={{ position: 'absolute' }}
      />
      {area !== null && placement !== null && placement.scale > 0 && (
        <SelectionLayer
          key={selection.screenKey}
          dashboard={dashboard}
          screen={screen}
          assets={assets}
          placement={placement}
          area={area}
          guides={guides}
          panning={cursor !== undefined}
          control={selection}
          move={move}
          resize={resize}
          rotate={rotate}
          live={live}
          snapping={snapping}
          covered={tool.picked !== null || buttons.trying}
          onOpenWidget={onOpenWidget}
          onEditText={(path) => {
            textEdit.open(path, Symbol());
          }}
        />
      )}
      {tool.picked !== null && placement !== null && placement.scale > 0 && (
        <AddLayer
          key={`add ${selection.screenKey}`}
          dashboard={dashboard}
          screen={screen}
          assets={assets}
          placement={placement}
          panning={cursor !== undefined}
          kind={tool.picked}
          selected={selection.selection?.paths ?? []}
          guides={guides.guides}
          snapping={snapping}
          drawingRef={tool.drawingRef}
          onPlace={(...placed) => {
            tool.pick(null);
            onPlace(...placed);
          }}
        />
      )}
      {buttons.trying && placement !== null && placement.scale > 0 && (
        <ButtonPressLayer
          dashboard={dashboard}
          screen={screen}
          assets={assets}
          placement={placement}
          panning={cursor !== undefined}
          onPress={buttons.setHeld}
          onToggle={buttons.toggle}
        />
      )}
      {placement !== null && placement.scale > 0 && (
        <TextEditor
          dashboard={dashboard}
          screen={screen}
          assets={assets}
          placement={placement}
          edit={textEdit}
        />
      )}
    </div>
  );
}
