// The pictures SimHub keeps beside a dashboard: docs/format/package.md, "Preview pictures".
import type { DashboardFile, DashboardPackage, PackageFile } from './dashboard';
import type { Size } from './geometry';
import { mainPreviewIndex } from './screen-metadata';
import { layerFlags } from './screen-settings';

const MAIN_HEIGHT = 300;
const SCREEN_HEIGHT = 100;

export interface PreviewPicture {
  readonly path: string;
  /** The screen it shows. */
  readonly screenIndex: number;
  readonly maxHeight: number;
}

/** The pictures a dashboard has: its own, then one for each screen that is not a layer screen. */
export function previewPictures({ fileName, dashboard }: DashboardFile): PreviewPicture[] {
  const screens = dashboard.Screens ?? [];
  if (screens.length === 0) return [];
  return [
    {
      path: `${fileName}.png`,
      screenIndex: mainPreviewIndex(screens),
      maxHeight: MAIN_HEIGHT,
    },
    ...screens.flatMap((screen, screenIndex) =>
      layerFlags(screen).length > 0
        ? []
        : [
            {
              path: `${fileName}.${String(screenIndex).padStart(2, '0')}.png`,
              screenIndex,
              maxHeight: SCREEN_HEIGHT,
            },
          ],
    ),
  ];
}

/** The size of a picture of a `base` sized screen: scaled down to `maxHeight`, never up. */
export function pictureSize(base: Size, maxHeight: number): Size {
  const scale = Math.min(1, maxHeight / base.height);
  return {
    width: Math.max(1, Math.round(base.width * scale)),
    height: Math.max(1, Math.round(base.height * scale)),
  };
}

/** The package with `pictures` as its only preview pictures. */
export function withPreviewPictures(
  dashboardPackage: DashboardPackage,
  pictures: readonly PackageFile[],
): DashboardPackage {
  const { main, widgets, otherFiles } = dashboardPackage;
  const names = [main, ...widgets].map(({ fileName }) => fileName.toLowerCase());
  const isPicture = (path: string) => {
    const owner = /^(.+?\.djson)\.(?:(?:\d+\.)?png|jpg)$/.exec(path.toLowerCase())?.[1];
    return owner !== undefined && names.includes(owner);
  };
  return {
    ...dashboardPackage,
    otherFiles: [...otherFiles.filter(({ path }) => !isPicture(path)), ...pictures],
  };
}
