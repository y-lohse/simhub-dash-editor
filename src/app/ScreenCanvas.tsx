import { useEffect, useRef, useState } from 'react';
import type { Dashboard, Screen } from '../model/dashboard';
import { drawScreen } from '../renderer/draw-screen';
import type { LoadedImage } from '../renderer/images';
import { fitScale } from '../renderer/geometry';
import { baseSize } from '../renderer/render-screen';
import type { TextFonts } from '../renderer/text-item';

interface Props {
  dashboard: Dashboard;
  screen: Screen;
  /** The dashboard's decoded images, by name. */
  images: ReadonlyMap<string, LoadedImage<ImageBitmap>>;
  /** Already loaded. */
  fonts: TextFonts;
}

const MAX_HEIGHT_SHARE_OF_VIEWPORT = 0.7;

/** The screen drawn at the largest size that fits the available width and most of the viewport height. */
export function ScreenCanvas({ dashboard, screen, images, fonts }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (container === null || canvas === null) return;

    const draw = () => {
      const base = baseSize(dashboard);
      const scale =
        base === null
          ? 0
          : fitScale(base, {
              width: container.clientWidth,
              height: window.innerHeight * MAX_HEIGHT_SHARE_OF_VIEWPORT,
            });
      if (base !== null) {
        canvas.style.width = `${String(base.width * scale)}px`;
        canvas.style.height = `${String(base.height * scale)}px`;
      }
      setWarnings(
        drawScreen(canvas, dashboard, screen, { fonts, images }, scale * window.devicePixelRatio)
          .warnings,
      );
    };

    // Drawing resizes the container, so it waits for the next frame: resizing inside the
    // observer's callback makes the browser report a ResizeObserver loop.
    let frame = 0;
    const scheduleDraw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    };
    // The observer fires once right away, then on every size change; window resizes also cover
    // zoom and devicePixelRatio changes.
    const observer = new ResizeObserver(scheduleDraw);
    observer.observe(container);
    window.addEventListener('resize', scheduleDraw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', scheduleDraw);
    };
  }, [dashboard, screen, images, fonts]);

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
