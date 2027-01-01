import type { Dashboard, Screen } from '../model/dashboard';
import { backingSize, type Box, type Matrix, type Size } from './geometry';
import {
  baseSize,
  renderScreen,
  type RenderResult,
  type ScreenAssets,
  type ScreenContext,
} from './render-screen';

/** An `HTMLCanvasElement`, or the test canvas (see render-context.ts). */
export interface DrawTarget<Bitmap> {
  width: number;
  height: number;
  getContext(contextId: '2d'): ScreenContext<Bitmap> | null;
}

/**
 * Sizes `canvas` to the dashboard's base resolution times `pixelRatio` (device pixels per base
 * pixel: the display scale times `devicePixelRatio`, so HiDPI stays crisp) and draws the screen.
 * The caller sets the canvas's CSS size. With `part`, in device pixels from the screen's top-left
 * corner, the canvas is that part of the drawing only.
 */
export function drawScreen<Bitmap extends Size>(
  canvas: DrawTarget<NoInfer<Bitmap>>,
  dashboard: Dashboard,
  screen: Screen,
  assets: ScreenAssets<Bitmap>,
  pixelRatio: number,
  part?: Box,
): RenderResult {
  const base = baseSize(dashboard);
  if (base === null) {
    canvas.width = 0;
    canvas.height = 0;
    return { warnings: ['The dashboard has no valid BaseWidth and BaseHeight; nothing is drawn.'] };
  }
  const size = backingSize(base, pixelRatio);
  const shown = part ?? { left: 0, top: 0, ...size };
  canvas.width = shown.width;
  canvas.height = shown.height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('The browser gave no 2D context for the canvas');
  const { a, b, c, d, e, f } = screenMatrix(base, pixelRatio, shown);
  ctx.setTransform(a, b, c, d, e, f);
  return renderScreen(ctx, base, dashboard, screen, assets);
}

/** From dashboard pixels to those of a canvas that is `part` of the drawing. */
export function screenMatrix(base: Size, pixelRatio: number, part: Box): Matrix {
  const size = backingSize(base, pixelRatio);
  return {
    a: size.width / base.width,
    b: 0,
    c: 0,
    d: size.height / base.height,
    e: -part.left,
    f: -part.top,
  };
}
