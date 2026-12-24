import { useEffect, useRef } from 'react';
import type { Dashboard, Screen } from '../model/dashboard';
import { drawScreen } from '../renderer/draw-screen';
import { baseSize, type ScreenAssets } from '../renderer/render-screen';
import { visiblePart } from './canvas-view';
import { SelectionLayer } from './SelectionLayer';
import { useCanvasGestures } from './use-canvas-gestures';
import type { CanvasView } from './use-canvas-view';
import type { ItemMove } from './use-item-move';
import type { ItemResize } from './use-item-resize';
import type { SelectionControl } from './use-item-selection';

interface Props {
  dashboard: Dashboard;
  screen: Screen;
  assets: ScreenAssets<ImageBitmap | HTMLCanvasElement>;
  view: CanvasView;
  selection: SelectionControl;
  move: ItemMove;
  resize: ItemResize;
  /** Whether `screen` is computed, not as the file writes it. */
  live: boolean;
  /** Shows a screen of the widget file of that name, in any case. */
  onOpenWidget: (fileName: string, screenIndex: number) => void;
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
  live,
  onOpenWidget,
  onWarnings,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { placement, area, setArea } = view;
  const cursor = useCanvasGestures(containerRef, view);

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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null || area === null) return;
    const base = baseSize(dashboard);
    if (base === null || placement === null) {
      onWarnings(drawScreen(canvas, dashboard, screen, assets, 0).warnings);
      return;
    }
    const { pixelRatio, drawing, css } = visiblePart(placement, base, area, area.devicePixelRatio);
    canvas.style.left = `${String(css.left)}px`;
    canvas.style.top = `${String(css.top)}px`;
    canvas.style.width = `${String(css.width)}px`;
    canvas.style.height = `${String(css.height)}px`;
    onWarnings(drawScreen(canvas, dashboard, screen, assets, pixelRatio, drawing).warnings);
  }, [dashboard, screen, assets, placement, area, onWarnings]);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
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
      {!view.preview && placement !== null && placement.scale > 0 && (
        <SelectionLayer
          key={selection.screenKey}
          dashboard={dashboard}
          screen={screen}
          assets={assets}
          placement={placement}
          panning={cursor !== undefined}
          control={selection}
          move={move}
          resize={resize}
          live={live}
          onOpenWidget={onOpenWidget}
        />
      )}
    </div>
  );
}
