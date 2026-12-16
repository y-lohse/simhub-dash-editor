// What the CLI and visual tests exchange with the render page through Playwright.

export interface RenderRequest {
  /** The files of the dashboard, paths as the app gets them from a file picker. */
  files: { path: string; base64: string }[];
  /** A widget's file name; null for the main dashboard. */
  widget: string | null;
  /** A screen name or 0-based index; null for every screen. */
  screen: string | null;
}

export interface RenderedScreen {
  index: number;
  name: string;
  pngBase64: string;
  warnings: string[];
}

export type RenderResponse =
  | { ok: true; folderName: string; loadWarnings: string[]; screens: RenderedScreen[] }
  | { ok: false; error: string };
