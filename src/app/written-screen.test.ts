import { describe, expect, it } from 'vitest';
import type { DashboardFile, Screen } from '../model/dashboard';
import type { ScreenAssets } from '../renderer/render-screen';
import { writtenScreen } from './written-screen';

const screens: Screen[] = [
  { Name: 'race', BackgroundLayerScreenId: 'back', ForegroundLayerScreenId: 'front' },
  // Named layers are drawn although their formula would switch them off.
  { Name: 'back', ScreenId: 'back', IsBackgroundLayer: true },
  {
    Name: 'front',
    ScreenId: 'front',
    IsForegroundLayer: true,
    ForegroundLayerScreenId: 'front',
  },
  { Name: 'overlay', IsOverlayLayer: true },
  { Name: 'lost', BackgroundLayerScreenId: 'gone' },
];

const file = (): DashboardFile => ({
  fileName: 'Test.djson',
  dashboard: { Screens: screens },
  metadata: null,
  images: null,
});

const assets: Pick<ScreenAssets<unknown>, 'widgetScreens' | 'layerCopies' | 'layerScreens'> = {
  widgetScreens: new Map(),
  layerCopies: new Map(),
  layerScreens: { below: [], above: [] },
};

function drawn(index: number, inMainFile = true) {
  const main = file();
  const written = writtenScreen(main, inMainFile ? main : file(), index, assets);
  if (written === null) return null;
  const { below, above } = written.assets.layerScreens;
  return {
    screen: written.screen.Name,
    below: below.map((layer) => layer.screen.Name),
    above: above.map((layer) => layer.screen.Name),
  };
}

describe('writtenScreen', () => {
  it('draws the background and foreground layers the screen names, and no overlay', () => {
    expect(drawn(0)).toEqual({ screen: 'race', below: ['back'], above: ['front'] });
  });

  it("draws nothing with a layer screen, a widget file's screen or an unknown ScreenId", () => {
    expect(drawn(2)).toEqual({ screen: 'front', below: [], above: [] });
    expect(drawn(0, false)).toEqual({ screen: 'race', below: [], above: [] });
    expect(drawn(4)).toEqual({ screen: 'lost', below: [], above: [] });
  });

  it('has nothing for a screen the file does not have', () => {
    expect(drawn(9)).toBeNull();
  });
});
