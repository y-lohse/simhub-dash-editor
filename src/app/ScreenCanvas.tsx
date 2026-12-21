import { useEffect, useRef, useState } from 'react';
import type { Dashboard, Screen } from '../model/dashboard';
import { drawScreen } from '../renderer/draw-screen';
import { fitScale } from '../renderer/geometry';
import { baseSize, type ScreenAssets } from '../renderer/render-screen';

interface Props {
  dashboard: Dashboard;
  screen: Screen;
  assets: ScreenAssets<ImageBitmap | HTMLCanvasElement>;
}

/** The room the canvas may take, in CSS pixels, and the device pixels per CSS pixel. */
interface Room {
  width: number;
  height: number;
  devicePixelRatio: number;
}

const MAX_HEIGHT_SHARE_OF_VIEWPORT = 0.7;

/**
 * The screen drawn at the largest size that fits the available width and most of the viewport
 * height. Draws only when a prop or the room changes.
 */
export function ScreenCanvas({ dashboard, screen, assets }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    const measure = () => {
      const next: Room = {
        width: container.clientWidth,
        height: window.innerHeight * MAX_HEIGHT_SHARE_OF_VIEWPORT,
        devicePixelRatio: window.devicePixelRatio,
      };
      setRoom((previous) =>
        previous?.width === next.width &&
        previous.height === next.height &&
        previous.devicePixelRatio === next.devicePixelRatio
          ? previous
          : next,
      );
    };
    // Drawing resizes the container, so measuring waits for the next frame: a draw caused by the
    // observer's callback makes the browser report a ResizeObserver loop.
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
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null || room === null) return;
    const base = baseSize(dashboard);
    const scale = base === null ? 0 : fitScale(base, room);
    if (base !== null) {
      canvas.style.width = `${String(base.width * scale)}px`;
      canvas.style.height = `${String(base.height * scale)}px`;
    }
    setWarnings(
      drawScreen(canvas, dashboard, screen, assets, scale * room.devicePixelRatio).warnings,
    );
  }, [dashboard, screen, assets, room]);

  return (
    <div ref={containerRef}>
      <canvas ref={canvasRef} role="img" aria-label="Screen preview" style={{ display: 'block' }} />
      {warnings.length > 0 && (
        <ul aria-label="Rendering warnings">
          {warnings.map((warning, index) => (
            <li key={index}>{warning}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
