import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Dashboard, Screen } from '../model/dashboard';
import { buttonAtPoint } from '../renderer/item-outlines';
import { baseSize, type ScreenAssets } from '../renderer/render-screen';
import { pointerToDashboard, type Placement } from './dashboard-point';

interface Props {
  dashboard: Dashboard;
  screen: Screen;
  assets: ScreenAssets<ImageBitmap | HTMLCanvasElement>;
  placement: Placement;
  /** Whether a press pans the canvas instead. */
  panning: boolean;
  /** The button held, by its `pressedKey`; null once it is let go. Must be stable. */
  onPress: (pressed: string | null) => void;
  /** A toggle button was clicked: pressed and released on it. */
  onToggle: (key: string) => void;
}

/**
 * The layer over the canvas while B is held: holds and clicks buttons with the pointer, and keeps
 * it from everything under the layer.
 */
export function ButtonPressLayer(props: Props) {
  const { dashboard, screen, assets, placement, panning, onPress, onToggle } = props;
  const down = useRef<{ pointer: number; key: string; toggle: boolean } | null>(null);
  const [overButton, setOverButton] = useState(false);
  // Letting go of B lets go of the button.
  useEffect(
    () => () => {
      onPress(null);
    },
    [onPress],
  );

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
    // The screen's settings stay open.
    event.stopPropagation();
    // Not a second finger, which would take over from the first.
    if (panning || event.button !== 0 || !event.isPrimary) return;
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
      style={{
        position: 'absolute',
        inset: 0,
        userSelect: 'none',
        cursor: panning ? 'inherit' : overButton ? 'pointer' : 'default',
      }}
      onPointerDown={onPointerDown}
      onPointerMove={(event) => {
        setOverButton(buttonUnder(event) !== null);
      }}
      onPointerUp={onPointerUp}
      onPointerCancel={release}
      onLostPointerCapture={release}
      // No menu, which would act on the selection.
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    />
  );
}
