import type { Dashboard, Screen } from '../model/dashboard';
import { backingSize } from './geometry';
import { baseSize, renderScreen, type RenderResult } from './render-screen';

/**
 * Sizes `canvas` to the dashboard's base resolution times `pixelRatio` (device pixels per base
 * pixel: the display scale times `devicePixelRatio`, so HiDPI stays crisp) and draws the screen.
 * The caller sets the canvas's CSS size.
 */
export function drawScreen(
  canvas: HTMLCanvasElement,
  dashboard: Dashboard,
  screen: Screen,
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
  return renderScreen(ctx, base, dashboard, screen);
}
