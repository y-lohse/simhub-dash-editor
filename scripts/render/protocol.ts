// What the CLI and visual tests exchange with the render page through Playwright.
import type { TestValue } from '../../src/app/test-values';
import type { LeaderboardCar } from '../../src/formula/leaderboard-field';
import type { GameState } from '../../src/live/screen-choice';

export interface RenderRequest {
  /** The files of the dashboard, paths as the app gets them from a file picker. */
  files: { path: string; base64: string }[];
  /** A widget's file name; null for the main dashboard, and with a live frame. */
  widget: string | null;
  /** A screen name or 0-based index; null for every written screen or automatic live choice. */
  screen: string | null;
  /** Crop to this item's surroundings by name or path. */
  item?: string;
  /** Null to draw the files as written. */
  live: LiveFrameRequest | null;
}

/**
 * One frame of the main dashboard computed from fixed test values, on a picked screen or Auto.
 * Plain data: the request reaches the page by value.
 */
export interface LiveFrameRequest {
  gameState: GameState;
  /** The values set in the test values panel, by input name; the others keep their starting value. */
  setValues: Record<string, TestValue>;
  /** The field of cars in leaderboard order, without game-specific data. */
  field: Omit<LeaderboardCar, 'gameSpecificData'>[];
  /** The local wall clock as DateTime ticks, read by date inputs set to now. */
  nowTicks: bigint;
  /** The frame's time on the live clock, which blinking follows. */
  nowMs: number;
  /** What every `rand` sample gives, in [0, 1). */
  random: number;
}

export interface RenderedScreen {
  index: number;
  name: string;
  pngBase64: string;
  warnings: string[];
  /** A live frame's formula, variable and screen problems; none for the files as written. */
  problems: string[];
}

export type RenderResponse =
  | {
      ok: true;
      inputs: string[];
      folderName: string;
      loadWarnings: string[];
      screens: RenderedScreen[];
    }
  | { ok: false; error: string };
