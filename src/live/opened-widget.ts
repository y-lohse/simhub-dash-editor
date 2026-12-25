// The widget opened on its own canvas, computed as part of the dashboard:
// docs/decisions/0023-widgets-on-their-own-canvas.md.
import type { DashboardFile } from '../model/dashboard';
import type { LiveScreen } from './compute-screen';
import type { LiveState } from './live-state';

/** A `WidgetItem` on the way to the opened widget, which the last step is. */
export interface OpenedStep {
  /** The item's path on the screen of the step before, or of the picked screen. */
  readonly path: string;
  /** The widget file held open, whatever the item's `FileName` gives meanwhile. */
  readonly file: DashboardFile;
  /** The screen held open; null for the one the item shows. */
  readonly screenIndex: number | null;
}

/** What a frame computed of the opened widget. */
export interface OpenedWidget {
  /** As if the widget's screen were the one shown: paths and problems start in it. */
  readonly live: LiveScreen;
  readonly screenIndex: number;
  /** The screen each step's item shows by itself, whatever is held open. */
  readonly pages: readonly number[];
  /** Whether the dashboard hides the widget, or something it is in. */
  readonly hidden: boolean;
  /** Whether the item applies the file's screen roles and formulas. */
  readonly roles: boolean;
  /** The item's own live state. */
  readonly state: LiveState;
}

/** One frame's search for the opened widget; filled in while the frame is computed. */
export interface Opening {
  readonly pages: number[];
  hidden: boolean;
  opened: OpenedWidget | null;
}

/** The steps left from one file's frame. */
export interface Way {
  readonly step: OpenedStep;
  readonly rest: readonly OpenedStep[];
  readonly opening: Opening;
}

export function wayTo(steps: readonly OpenedStep[], opening: Opening): Way | null {
  const [step, ...rest] = steps;
  return step === undefined ? null : { step, rest, opening };
}

/** Whether the item at `path` is the way's next widget or holds it. */
export function isOnWay(way: Way, path: string): boolean {
  return way.step.path === path || way.step.path.startsWith(`${path}.`);
}

/** The index of the child the way goes through, in the container at `path`. */
export function childOnWay(way: Way, path: string): number {
  return Number(way.step.path.slice(path.length + 1).split('.')[0]);
}
