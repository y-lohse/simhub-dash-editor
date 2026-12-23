import { useEffect, useRef, useState, type RefObject } from 'react';
import { wheelPixels, wheelZoomFactor } from './canvas-view';
import { isTextField } from './text-field';
import type { CanvasView } from './use-canvas-view';

/**
 * The wheel, pinch and Space + drag on the canvas area. Returns the cursor to show over it.
 */
export function useCanvasGestures(
  areaRef: RefObject<HTMLElement | null>,
  { preview, zoomBy, panBy }: CanvasView,
): 'grab' | 'grabbing' | undefined {
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Outlives the listeners, which change when Space is released during a drag.
  const drag = useRef<{ pointerId: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const element = areaRef.current;
    if (element === null) return;
    const onWheel = (event: WheelEvent) => {
      // Not passive: Cmd/Ctrl + wheel and pinch would zoom the page, a sideways scroll go back.
      event.preventDefault();
      const { x, y } = wheelPixels(event, {
        width: element.clientWidth,
        height: element.clientHeight,
      });
      if (event.ctrlKey || event.metaKey) {
        // A sideways movement only would end the fit without zooming.
        if (y === 0) return;
        const { left, top } = element.getBoundingClientRect();
        zoomBy(wheelZoomFactor(y), { x: event.clientX - left, y: event.clientY - top });
      } else {
        panBy(-x, -y);
      }
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', onWheel);
    };
  }, [areaRef, zoomBy, panBy]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || isTextField(event.target)) return;
      setSpaceHeld(true);
      // A focused button or other control keeps its Space.
      const { target } = event;
      if (
        target === document.body ||
        (target instanceof Node && areaRef.current?.contains(target))
      ) {
        event.preventDefault();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpaceHeld(false);
    };
    const onBlur = () => {
      setSpaceHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [areaRef]);

  useEffect(() => {
    const element = areaRef.current;
    if (element === null) return;
    const onDown = (event: PointerEvent) => {
      if (!spaceHeld || preview || event.button !== 0) return;
      event.preventDefault();
      // A button still focused would be pressed when Space is released.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      element.setPointerCapture(event.pointerId);
      drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      setDragging(true);
    };
    const onMove = (event: PointerEvent) => {
      if (drag.current?.pointerId !== event.pointerId) return;
      panBy(event.clientX - drag.current.x, event.clientY - drag.current.y);
      drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const onEnd = (event: PointerEvent) => {
      if (drag.current?.pointerId !== event.pointerId) return;
      drag.current = null;
      setDragging(false);
    };
    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointermove', onMove);
    element.addEventListener('lostpointercapture', onEnd);
    return () => {
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('lostpointercapture', onEnd);
    };
  }, [areaRef, spaceHeld, preview, panBy]);

  if (preview) return undefined;
  if (dragging) return 'grabbing';
  return spaceHeld ? 'grab' : undefined;
}
