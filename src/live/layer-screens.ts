// Which layer screens are drawn with the main screen: docs/format/simhub-item-model.md, "Overlay
// and layer screens".
import type { DashboardFile, Screen } from '../model/dashboard';
import type { FrameTime, TestValues } from './live-formula';
import type { LiveState } from './live-state';
import { screenFormulaOn, type ScreenProblem } from './screen-choice';

/** The layer screens drawn with a main screen this frame, by index in the file's `Screens`. */
export interface LayerScreenChoice {
  /** Under the main screen, the first lowest. */
  readonly background: readonly number[];
  /** Over the main screen, the first lowest. */
  readonly foreground: readonly number[];
  /** Over the foreground layers, the first lowest. */
  readonly overlays: readonly number[];
  /** Each problem of the overlay triggers once. */
  readonly problems: readonly ScreenProblem[];
}

/** One overlay screen's showing, kept from frame to frame. */
export interface OverlayState {
  /** The frame time it was shown from; null while it is hidden. */
  shownSinceMs: number | null;
  /** Hidden by `OverlayMaxDuration` while still triggered: it waits for the trigger to drop. */
  expired: boolean;
}

type LayerKind = 'background' | 'foreground' | 'overlay';

/** The kind of layer the screen is; null for a screen that is not a layer. */
export function layerKind(screen: Screen): LayerKind | null {
  if (screen.IsOverlayLayer === true) return 'overlay';
  if (screen.IsBackgroundLayer === true) return 'background';
  if (screen.IsForegroundLayer === true) return 'foreground';
  return null;
}

/**
 * Computes every overlay screen's trigger and showing for this frame, then picks the layer screens
 * drawn with the main screen `mainIndex` (null when it is not one of the file's screens: then no
 * layer is drawn, but the overlays still follow their triggers). `enabled` is this frame's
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
  const shownOverlays = new Set<number>();
  for (const [index, screen] of screens.entries()) {
    if (layerKind(screen) !== 'overlay') continue;
    const triggered = screenFormulaOn(
      file,
      index,
      'OverlayTriggerExpression',
      testValues,
      time,
      state,
      problems,
    );
    if (overlayShown(screen, overlayState(state, file, index), triggered, time.nowMs)) {
      shownOverlays.add(index);
    }
  }
  const main = mainIndex === null ? undefined : screens[mainIndex];
  const drawn = (kind: LayerKind) =>
    main === undefined || layerKind(main) !== null
      ? []
      : screens.flatMap((screen, index) =>
          layerKind(screen) === kind &&
          enabled[index] === true &&
          (kind !== 'overlay' || (shownOverlays.has(index) && main.AllowOverlays !== false))
            ? [index]
            : [],
        );
  return {
    background: drawn('background'),
    foreground: drawn('foreground'),
    overlays: drawn('overlay'),
    problems: [...problems.values()],
  };
}

function overlayState(state: LiveState, file: DashboardFile, index: number): OverlayState {
  const key = `${file.fileName}/screen ${String(index)}`;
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
