import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { fileIdentity } from '../model/file-identity';
import type { LoadedImages } from './images';
import type { ScreenAssets } from './render-screen';
import type { TextFonts } from './text-item';

export function browserScreenAssets(
  dashboardPackage: DashboardPackage,
  file: DashboardFile,
  fonts: TextFonts,
  images: ReadonlyMap<string, LoadedImages<ImageBitmap>>,
): ScreenAssets<ImageBitmap | HTMLCanvasElement> {
  return {
    fonts,
    images: images.get(fileIdentity(file))?.images ?? new Map(),
    widgetScreens: new Map(),
    layerCopies: new Map(),
    layerScreens: { below: [], above: [] },
    widgets: new Map(
      dashboardPackage.widgets.map((widget) => [
        widget.fileName.toLowerCase(),
        {
          dashboard: widget.dashboard,
          images: images.get(fileIdentity(widget))?.images ?? new Map(),
        },
      ]),
    ),
    createSurface(width, height) {
      const bitmap = document.createElement('canvas');
      bitmap.width = width;
      bitmap.height = height;
      const ctx = bitmap.getContext('2d');
      if (ctx === null) throw new Error('The browser gave no 2D context for the offscreen canvas');
      return { ctx, bitmap };
    },
  };
}
