// docs/format/simhub-item-model.md, "Overlay and layer screens", "Static mode".
import { isLayerScreen } from '../live/screen-choice';
import type { DashboardFile, Screen } from '../model/dashboard';
import type { LayerScreen, ScreenAssets } from '../renderer/render-screen';

/**
 * What static mode draws of the screen `screenIndex` of `file`: the screen as the file writes it,
 * and `assets` with the layer screens it names when `file` is the main file. `assets` must hold no
 * computed widget screens or layer copies.
 */
export function writtenScreen<
  Assets extends Pick<ScreenAssets<unknown>, 'widgetScreens' | 'layerCopies' | 'layerScreens'>,
>(
  main: DashboardFile,
  file: DashboardFile,
  screenIndex: number,
  assets: Assets,
): { screen: Screen; assets: Assets } | null {
  const screens = file.dashboard.Screens ?? [];
  const screen = screens[screenIndex];
  if (screen === undefined) return null;
  if (file !== main || isLayerScreen(screen)) return { screen, assets };
  const named = (id: string | undefined): LayerScreen[] => {
    const layer = id === undefined ? undefined : screens.find((other) => other.ScreenId === id);
    if (layer === undefined) return [];
    const { widgetScreens, layerCopies } = assets;
    return [{ screen: layer, widgetScreens, layerCopies }];
  };
  const layerScreens = {
    below: named(screen.BackgroundLayerScreenId),
    above: named(screen.ForegroundLayerScreenId),
  };
  return { screen, assets: { ...assets, layerScreens } };
}
