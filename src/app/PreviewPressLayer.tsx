import { useEffect, useRef, type PointerEvent } from 'react';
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
  /** A toggle button was clicked: pressed and released on it. */
  onToggle: (key: string) => void;
}

/** The layer above the canvas in Preview: holds and clicks buttons with the pointer. */
export function PreviewPressLayer(props: Props) {
  const { dashboard, screen, assets, placement, onPress, onToggle } = props;
  const down = useRef<{ pointer: number; key: string; toggle: boolean } | null>(null);
  // Leaving Preview, or the window, lets go without a release.
  useEffect(() => {
    const release = () => {
      down.current = null;
      onPress(null);
    };
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('blur', release);
      release();
    };
  }, [onPress]);

  const buttonUnder = (event: PointerEvent<HTMLElement>) => {
    const base = baseSize(dashboard);
    if (base === null) return null;
    const { left, top } = event.currentTarget.getBoundingClientRect();
    const at = { x: event.clientX - left, y: event.clientY - top };
    const { below, above } = assets.layerScreens;
    const main = { screen, widgetScreens: assets.widgetScreens, layerCopies: assets.layerCopies };
    return buttonAtPoint(
      base,
      [...below, main, ...above],
      assets,
      pointerToDashboard(at, placement),
    );
  };
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    // Not a second finger, which would take over from the first.
    if (event.button !== 0 || !event.isPrimary) return;
    const hit = buttonUnder(event);
    if (hit === null) return;
    // The release arrives here also from outside the window.
    event.currentTarget.setPointerCapture(event.pointerId);
    down.current = { pointer: event.pointerId, ...hit };
    onPress(hit.key);
  };
  const release = () => {
    down.current = null;
    onPress(null);
  };
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const held = down.current;
    // docs/format/simhub-item-model.md, "ButtonItem": released off the button is no click.
    if (held?.toggle === true && held.pointer === event.pointerId) {
      if (buttonUnder(event)?.key === held.key) onToggle(held.key);
    }
    release();
  };

  return (
    <div
      data-testid="press-layer"
      style={{ position: 'absolute', inset: 0, userSelect: 'none' }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={release}
      onLostPointerCapture={release}
    />
  );
}
