import type { LiveLayers } from '../live/compute-frame';
import type { BindingProblem, LiveScreen, LiveWidgetScreen } from '../live/compute-screen';
import { createLiveState, type LiveState } from '../live/live-state';
import type { DashboardPackage, Item, Screen } from '../model/dashboard';

export const FRAME_INTERVAL_MS = 1000 / 60;

/**
 * Says which animation-frame timestamps start a live frame: at most one per 1/60 s slot, the slots
 * centred on the first timestamp so that a 60 Hz display's jitter never skips a frame.
 */
export function createFrameThrottle(): (nowMs: number) => boolean {
  let origin: number | undefined;
  let lastSlot = -1;
  return (nowMs) => {
    origin ??= nowMs;
    const slot = Math.round((nowMs - origin) / FRAME_INTERVAL_MS);
    if (slot <= lastSlot) return false;
    lastSlot = slot;
    return true;
  };
}

/**
 * What the app shows of the live computation: the screen to draw, the screens of its widgets, the
 * children of its layers' extra copies and the formula problems.
 */
export interface ShownFrame {
  readonly screen: Screen;
  readonly widgets: ReadonlyMap<string, LiveWidgetScreen>;
  readonly layerCopies: ReadonlyMap<string, readonly Item[]>;
  readonly problems: readonly BindingProblem[];
}

/**
 * The frame to show after `computed`: `shown` itself when nothing visible changed. The computed
 * screen shares unchanged objects, so an identical screen object means an identical drawing.
 */
export function nextShownFrame(shown: ShownFrame | null, computed: LiveScreen): ShownFrame {
  if (
    shown !== null &&
    shown.screen === computed.screen &&
    sameWidgets(shown.widgets, computed.widgets) &&
    sameLayerCopies(shown.layerCopies, computed.layerCopies) &&
    sameProblems(shown.problems, computed.problems)
  ) {
    return shown;
  }
  return computed;
}

/** `shown` itself when `computed` draws the same layer screens with the same problems. */
export function nextShownLayers(shown: LiveLayers | null, computed: LiveLayers): LiveLayers {
  if (
    shown !== null &&
    sameLayerScreens(shown.below, computed.below) &&
    sameLayerScreens(shown.above, computed.above)
  ) {
    return shown;
  }
  return computed;
}

function sameLayerScreens(a: LiveLayers['below'], b: LiveLayers['below']): boolean {
  return (
    a.length === b.length &&
    a.every((layer, i) => {
      const other = b[i];
      return (
        other !== undefined &&
        layer.screenIndex === other.screenIndex &&
        layer.screen === other.screen &&
        sameWidgets(layer.widgets, other.widgets) &&
        sameLayerCopies(layer.layerCopies, other.layerCopies) &&
        sameProblems(layer.problems, other.problems)
      );
    })
  );
}

function sameWidgets(
  a: ReadonlyMap<string, LiveWidgetScreen>,
  b: ReadonlyMap<string, LiveWidgetScreen>,
): boolean {
  return (
    a.size === b.size &&
    [...a].every(([path, widget]) => {
      const other = b.get(path);
      return other?.screen === widget.screen && other.screenIndex === widget.screenIndex;
    })
  );
}

function sameLayerCopies(
  a: ReadonlyMap<string, readonly Item[]>,
  b: ReadonlyMap<string, readonly Item[]>,
): boolean {
  return (
    a.size === b.size &&
    [...a].every(([key, children]) => {
      const other = b.get(key);
      return other?.length === children.length && children.every((child, i) => child === other[i]);
    })
  );
}

function sameProblems(a: readonly BindingProblem[], b: readonly BindingProblem[]): boolean {
  return (
    a.length === b.length &&
    a.every((problem, i) => {
      const other = b[i];
      return (
        other !== undefined &&
        problem.file === other.file &&
        problem.screen === other.screen &&
        problem.item === other.item &&
        problem.property === other.property &&
        problem.reason === other.reason &&
        problem.widget === other.widget &&
        problem.copy === other.copy
      );
    })
  );
}

/** The live state of the open dashboard, kept across screen switches. */
export interface LiveSession {
  readonly dashboardPackage: DashboardPackage;
  readonly state: LiveState;
}

/** `previous` while the same dashboard is open; a fresh state for another one. */
export function liveSession(
  previous: LiveSession | null,
  dashboardPackage: DashboardPackage,
): LiveSession {
  return previous?.dashboardPackage === dashboardPackage
    ? previous
    : { dashboardPackage, state: createLiveState() };
}
