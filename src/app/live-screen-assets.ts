import type { LiveLayers } from '../live/compute-frame';
import type { LiveLayerScreen, LiveScreen } from '../live/compute-screen';
import type { ScreenAssets } from '../renderer/render-screen';

/** `assets` with what a live frame computed besides its screen: widget screens, layer copies, layer screens. */
export function withLiveFrame<Bitmap>(
  assets: ScreenAssets<Bitmap>,
  { widgets, layerCopies }: Pick<LiveScreen, 'widgets' | 'layerCopies'>,
  { below, above }: LiveLayers,
): ScreenAssets<Bitmap> {
  const drawn = (layer: LiveLayerScreen) => ({
    screen: layer.screen,
    widgetScreens: layer.widgets,
    layerCopies: layer.layerCopies,
  });
  return {
    ...assets,
    widgetScreens: widgets,
    layerCopies,
    layerScreens: { below: below.map(drawn), above: above.map(drawn) },
  };
}
