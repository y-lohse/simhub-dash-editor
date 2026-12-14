import type { Dashboard, Screen } from '../model/dashboard';
import { backingSize, type Size } from './geometry';
import type { LoadedImage } from './images';
import { baseSize, renderScreen, type RenderResult, type ScreenContext } from './render-screen';

/** An `HTMLCanvasElement`, or the test canvas (see render-context.ts). */
export interface DrawTarget<Bitmap> {
  width: number;
  height: number;
  getContext(
    contextId: '2d',
  ): (ScreenContext<Bitmap> & Pick<CanvasRenderingContext2D, 'setTransform'>) | null;
}

/**
 * Sizes `canvas` to the dashboard's base resolution times `pixelRatio` (device pixels per base
 * pixel: the display scale times `devicePixelRatio`, so HiDPI stays crisp) and draws the screen.
 * The caller sets the canvas's CSS size.
 */
export function drawScreen<Bitmap extends Size>(
  canvas: DrawTarget<NoInfer<Bitmap>>,
  dashboard: Dashboard,
  screen: Screen,
  images: ReadonlyMap<string, LoadedImage<Bitmap>>,
  pixelRatio: number,
): RenderResult {
  const base = baseSize(dashboard);
  if (base === null) {
    canvas.width = 0;
    canvas.height = 0;
    return { warnings: ['The dashboard has no valid BaseWidth and BaseHeight; nothing is drawn.'] };
  }
  const size = backingSize(base, pixelRatio);
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('The browser gave no 2D context for the canvas');
  ctx.setTransform(size.width / base.width, 0, 0, size.height / base.height, 0, 0);
  return renderScreen(ctx, base, dashboard, screen, images);
}
