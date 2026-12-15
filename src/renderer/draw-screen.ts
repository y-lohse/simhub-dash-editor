import type { Dashboard, Screen } from '../model/dashboard';
import { backingSize } from './geometry';
import type { RenderContext } from './render-context';
import { baseSize, renderScreen, type RenderResult } from './render-screen';
import type { TextFonts } from './text-item';

/** An `HTMLCanvasElement`, or the test canvas (see render-context.ts). */
export interface DrawTarget {
  width: number;
  height: number;
  getContext(
    contextId: '2d',
  ): (RenderContext & Pick<CanvasRenderingContext2D, 'setTransform'>) | null;
}

/**
 * Sizes `canvas` to the dashboard's base resolution times `pixelRatio` (device pixels per base
 * pixel: the display scale times `devicePixelRatio`, so HiDPI stays crisp) and draws the screen.
 * The caller sets the canvas's CSS size.
 */
export function drawScreen(
  canvas: DrawTarget,
  dashboard: Dashboard,
  screen: Screen,
  fonts: TextFonts,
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
  return renderScreen(ctx, base, dashboard, screen, fonts);
}
