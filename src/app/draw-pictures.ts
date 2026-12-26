import { screenLabel } from '../live/screen-choice';
import { computeStill, type LiveMoment } from '../live/still-frame';
import type { DashboardPackage, PackageFile } from '../model/dashboard';
import { pictureSize, previewPictures, type PreviewPicture } from '../model/preview-pictures';
import { browserScreenAssets } from '../renderer/browser-screen-assets';
import { drawScreen } from '../renderer/draw-screen';
import { loadFonts, unloadFonts } from '../renderer/font-faces';
import { decodeImageBitmap, loadDashboardImages } from '../renderer/images';
import type { ScreenAssets } from '../renderer/render-screen';
import { withLiveFrame } from './live-screen-assets';

export interface DrawnPictures {
  readonly files: readonly PackageFile[];
  /** The screens with a picture that could not be made. */
  readonly leftOut: readonly string[];
}

/**
 * The preview pictures of the dashboard as it was at `moment`. Loads fonts and images of its own: an
 * edit made meanwhile releases the canvas's.
 */
export async function drawPictures(
  dashboardPackage: DashboardPackage,
  moment: LiveMoment,
): Promise<DrawnPictures> {
  const { main } = dashboardPackage;
  const pictures = previewPictures(main);
  const [fonts, images] = await Promise.all([
    loadFonts(dashboardPackage.fonts, document.fonts),
    loadDashboardImages(dashboardPackage, decodeImageBitmap),
  ]);
  const files: PackageFile[] = [];
  const leftOut: string[] = [];
  try {
    const assets = {
      ...browserScreenAssets(dashboardPackage, main, fonts, images),
      placeholders: false,
    };
    for (const screenIndex of new Set(pictures.map((picture) => picture.screenIndex))) {
      // The page goes on between two screens.
      await new Promise((resolve) => setTimeout(resolve));
      try {
        const own = pictures.filter((picture) => picture.screenIndex === screenIndex);
        files.push(...drawScreenPictures(dashboardPackage, screenIndex, own, assets, moment));
      } catch {
        leftOut.push(screenLabel(main.dashboard.Screens?.[screenIndex] ?? {}, screenIndex));
      }
    }
  } finally {
    unloadFonts(fonts, document.fonts);
    for (const loaded of images.values()) {
      for (const { bitmap } of loaded.images.values()) bitmap.close();
    }
  }
  return { files, leftOut };
}

/** Throws when one cannot be made: an SVG with a `foreignObject` keeps the canvas from being read. */
function drawScreenPictures(
  dashboardPackage: DashboardPackage,
  screenIndex: number,
  pictures: readonly PreviewPicture[],
  assets: ScreenAssets<ImageBitmap | HTMLCanvasElement>,
  moment: LiveMoment,
): PackageFile[] {
  const { live, layers } = computeStill(dashboardPackage, screenIndex, moment);
  if (live === null) throw new Error('The screen was not computed');
  const canvas = document.createElement('canvas');
  drawScreen(
    canvas,
    dashboardPackage.main.dashboard,
    live.screen,
    withLiveFrame(assets, live, layers),
    1,
  );
  return pictures.map(({ path, maxHeight }) => ({ path, bytes: scaledPng(canvas, maxHeight) }));
}

function scaledPng(drawn: HTMLCanvasElement, maxHeight: number): Uint8Array {
  const picture = document.createElement('canvas');
  Object.assign(picture, pictureSize(drawn, maxHeight));
  const ctx = picture.getContext('2d');
  if (ctx === null) throw new Error('The browser gave no 2D context for the picture');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(drawn, 0, 0, picture.width, picture.height);
  // Not `toBlob`, which waits for an idle page.
  const [, base64 = ''] = picture.toDataURL('image/png').split(',');
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}
