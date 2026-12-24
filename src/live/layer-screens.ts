// Which layer screens are drawn with the main screen: docs/format/simhub-item-model.md, "Overlay
// and layer screens".
import type { DashboardFile, Screen } from '../model/dashboard';
import { screenIdentity } from '../model/screen-identity';
import { screenKey } from './item-inspection';
import type { FormulaFrame, FrameTime, TestValues } from './live-formula';
import type { LiveState } from './live-state';
import {
  isLayerScreen,
  screenFormulaOn,
  screenLabel,
  type LayerScreenIdProperty,
  type ScreenProblem,
} from './screen-choice';

/** The layer screens drawn with a main screen this frame, by index in the file's `Screens`. */
export interface LayerScreenChoice {
  /** Under the main screen: the one its `BackgroundLayerScreenId` names, or none. */
  readonly background: readonly number[];
  /** Over the main screen: the one its `ForegroundLayerScreenId` names, or none. */
  readonly foreground: readonly number[];
  /** Over the foreground layers, the first lowest. */
  readonly overlays: readonly number[];
  /** Each problem of the overlay triggers and of the layer screen ids once. */
  readonly problems: readonly ScreenProblem[];
}

/** One overlay screen's showing, kept from frame to frame. */
export interface OverlayState {
  /** The frame time it was shown from; null while it is hidden. */
  shownSinceMs: number | null;
  /** Hidden by `OverlayMaxDuration` while still triggered: it waits for the trigger to drop. */
  expired: boolean;
}

/**
 * Computes every overlay screen's trigger and showing for this frame, then picks the layer screens
 * drawn with the main screen `mainIndex` (null when it is not one of the file's screens: then no
 * layer is drawn, but the overlays still follow their triggers): the background and foreground
 * layers it names by `ScreenId`, and the overlays shown. `enabled` is this frame's
 * `ScreenChoice.enabled`: a layer screen that is off is not drawn.
 */
export function chooseLayerScreens(
  file: DashboardFile,
  mainIndex: number | null,
  enabled: readonly boolean[],
  testValues: TestValues,
  time: FrameTime,
  state: LiveState,
): LayerScreenChoice {
  const screens = file.dashboard.Screens ?? [];
  const problems = new Map<string, ScreenProblem>();
  const last = state.rootScreenName;
  const formulas: FormulaFrame = {
    file,
    testValues,
    time,
    state,
    screenNames: { active: last, root: last },
    passed: new Map(),
    repeatIndices: [],
  };
  const shownOverlays = new Set<number>();
  for (const [index, screen] of screens.entries()) {
    if (screen.IsOverlayLayer !== true) continue;
    const triggered = screenFormulaOn(formulas, index, 'OverlayTriggerExpression', problems);
    if (overlayShown(screen, overlayState(state, file, screen, index), triggered, time.nowMs)) {
      shownOverlays.add(index);
    }
  }
  const main = mainIndex === null ? undefined : screens[mainIndex];
  if (mainIndex === null || main === undefined || isLayerScreen(main)) {
    return { background: [], foreground: [], overlays: [], problems: [...problems.values()] };
  }
  const attached = (property: LayerScreenIdProperty, kind: string): number[] => {
    const id = main[property];
    if (id === undefined) return [];
    const index = screens.findIndex((screen) => screen.ScreenId === id);
    if (index < 0) {
      const problem = {
        file: file.fileName,
        screen: screenLabel(main, mainIndex),
        property,
        reason: `no screen has ScreenId "${id}"; no ${kind} layer is drawn`,
      };
      problems.set(JSON.stringify(Object.values(problem)), problem);
      return [];
    }
    return enabled[index] === true ? [index] : [];
  };
  return {
    background: attached('BackgroundLayerScreenId', 'background'),
    foreground: attached('ForegroundLayerScreenId', 'foreground'),
    overlays:
      main.AllowOverlays === false
        ? []
        : screens.flatMap((_, index) =>
            shownOverlays.has(index) && enabled[index] === true ? [index] : [],
          ),
    problems: [...problems.values()],
  };
}

function overlayState(
  state: LiveState,
  file: DashboardFile,
  screen: Screen,
  index: number,
): OverlayState {
  const key = screenKey(file.fileName, screenIdentity(screen, index));
  let overlay = state.overlays.get(key);
  if (overlay === undefined) {
    overlay = { shownSinceMs: null, expired: false };
    state.overlays.set(key, overlay);
  }
  return overlay;
}

/** Updates `overlay` for this frame's trigger and says whether the overlay is shown. */
function overlayShown(
  screen: Screen,
  overlay: OverlayState,
  triggered: boolean,
  nowMs: number,
): boolean {
  if (!triggered) overlay.expired = false;
  if (overlay.shownSinceMs === null) {
    if (triggered && !overlay.expired) overlay.shownSinceMs = nowMs;
  }
  if (overlay.shownSinceMs === null) return false;
  const elapsed = nowMs - overlay.shownSinceMs;
  const minimum = durationMs(screen.OverlayMinDuration);
  const maximum = durationMs(screen.OverlayMaxDuration);
  const overMaximum = maximum !== null && elapsed >= maximum;
  if ((triggered || (minimum !== null && elapsed < minimum)) && !overMaximum) return true;
  overlay.shownSinceMs = null;
  overlay.expired = triggered;
  return false;
}

/** A duration in seconds as milliseconds; null for none (missing, 0 or less, not finite). */
function durationMs(seconds: number | undefined): number | null {
  return seconds !== undefined && Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}
