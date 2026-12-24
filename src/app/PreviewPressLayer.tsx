import { useEffect, type PointerEvent } from 'react';
import type { Dashboard, Screen } from '../model/dashboard';
import { buttonAtPoint } from '../renderer/item-outlines';
import { baseSize, type ScreenAssets } from '../renderer/render-screen';
import { pointerToDashboard, type Placement } from './dashboard-point';

interface Props {
  dashboard: Dashboard;
  screen: Screen;
  assets: ScreenAssets<ImageBitmap | HTMLCanvasElement>;
  placement: Placement;
  /** The button held, by its `pressedKey`; null once it is let go. Must be stable. */
  onPress: (pressed: string | null) => void;
}

/** The layer above the canvas in Preview: holds a button down with the pointer. */
export function PreviewPressLayer({ dashboard, screen, assets, placement, onPress }: Props) {
  // Leaving Preview, or the window, lets go without a release.
  useEffect(() => {
    const release = () => {
      onPress(null);
    };
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('blur', release);
      release();
    };
  }, [onPress]);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const base = baseSize(dashboard);
    // Not a second finger, which would take over from the first.
    if (event.button !== 0 || !event.isPrimary || base === null) return;
    const { left, top } = event.currentTarget.getBoundingClientRect();
    const at = { x: event.clientX - left, y: event.clientY - top };
    const { below, above } = assets.layerScreens;
    const main = { screen, widgetScreens: assets.widgetScreens, layerCopies: assets.layerCopies };
    const hit = buttonAtPoint(
      base,
      [...below, main, ...above],
      assets,
      pointerToDashboard(at, placement),
    );
    if (hit === null) return;
    // The release arrives here also from outside the window.
    event.currentTarget.setPointerCapture(event.pointerId);
    onPress(hit);
  };
  const release = () => {
    onPress(null);
  };

  return (
    <div
      data-testid="press-layer"
      style={{ position: 'absolute', inset: 0, userSelect: 'none' }}
      onPointerDown={onPointerDown}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    />
  );
}
