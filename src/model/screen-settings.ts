// The settings of one screen: docs/format/simhub-item-model.md, "Screen settings". Each edit is the
// whole change, so it is one undo step, and gives the package itself when nothing changes.
import { childItems, isContainer } from './containers';
import type { DashboardFile, DashboardPackage, Formula, Item, Screen } from './dashboard';
import { updateFile, updateScreen } from './edit-dashboard';
import { withScreenMetadata } from './screen-metadata';
import { widgetFileNamed } from './widget-files';

export type ScreenKind = 'normal' | 'overlay' | 'background' | 'foreground';

export type LayerKind = 'background' | 'foreground';

export type ScreenRole = 'InGameScreen' | 'PitScreen' | 'IdleScreen';

export const KIND_NAMES: Record<ScreenKind, string> = {
  normal: 'Normal',
  overlay: 'Overlay',
  background: 'Background',
  foreground: 'Foreground',
};

export const ROLE_NAMES: readonly { role: ScreenRole; label: string; mark: string }[] = [
  { role: 'InGameScreen', label: 'Driving', mark: 'Driving' },
  { role: 'PitScreen', label: 'In the pits', mark: 'Pits' },
  { role: 'IdleScreen', label: 'Idle', mark: 'Idle' },
];

export function screenRoles(screen: Screen): string[] {
  const layers = layerFlags(screen).map((kind) => KIND_NAMES[kind]);
  return layers.length
    ? layers
    : ROLE_NAMES.flatMap(({ role, mark }) => (screen[role] === true ? [mark] : []));
}

export type ScreenFormulaKey = 'ScreenEnabledExpression' | 'OverlayTriggerExpression';

export type ScreenLimitKey =
  'RenderingSkip' | 'MinimumRefreshIntervalMS' | 'OverlayMinDuration' | 'OverlayMaxDuration';

const KIND_FLAGS = {
  overlay: 'IsOverlayLayer',
  background: 'IsBackgroundLayer',
  foreground: 'IsForegroundLayer',
} as const;

const LAYER_ID_KEYS = {
  background: 'BackgroundLayerScreenId',
  foreground: 'ForegroundLayerScreenId',
} as const;

/** The layer flags the screen has on, in the order the editor names them. */
export function layerFlags(screen: Screen): Exclude<ScreenKind, 'normal'>[] {
  return (['overlay', 'background', 'foreground'] as const).filter(
    (kind) => screen[KIND_FLAGS[kind]] === true,
  );
}

/** `mixed` when the file has several layer flags on, which is no single kind. */
export function screenKind(screen: Screen): ScreenKind | 'mixed' {
  const [first, ...rest] = layerFlags(screen);
  return rest.length > 0 ? 'mixed' : (first ?? 'normal');
}

export interface KindChanged {
  readonly dashboardPackage: DashboardPackage;
  /** The screens that no longer use it, by index, and as which layer. */
  readonly detached: readonly { readonly screenIndex: number; readonly layer: LayerKind }[];
}

/**
 * Writes the three layer flags. Screens using it as a layer it stops being no longer do
 * (docs/decisions/0021-screen-settings.md).
 */
export function setScreenKind(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  kind: ScreenKind,
): KindChanged {
  const detached: { screenIndex: number; layer: LayerKind }[] = [];
  const updated = updateFile(dashboardPackage, fileName, (file) => {
    const screens = file.dashboard.Screens ?? [];
    const screen = screens[screenIndex];
    if (screen === undefined || screenKind(screen) === kind) return file;
    const next = screens.with(screenIndex, {
      ...screen,
      IsForegroundLayer: kind === 'foreground',
      IsOverlayLayer: kind === 'overlay',
      IsBackgroundLayer: kind === 'background',
    });
    const { ScreenId } = screen;
    // A repeated id names the first screen that has it.
    if (
      ScreenId !== undefined &&
      screens.findIndex((s) => s.ScreenId === ScreenId) === screenIndex
    ) {
      for (const layer of ['background', 'foreground'] as const) {
        if (screen[KIND_FLAGS[layer]] !== true || kind === layer) continue;
        const key = LAYER_ID_KEYS[layer];
        for (const [index, other] of next.entries()) {
          if (other[key] !== ScreenId) continue;
          const kept = { ...other };
          Reflect.deleteProperty(kept, key);
          next[index] = kept;
          detached.push({ screenIndex: index, layer });
        }
      }
    }
    return withScreens(file, next);
  });
  return { dashboardPackage: updated, detached };
}

/** A missing role is off (docs/format/simhub-item-model.md, "Screen choice"). */
export function setScreenRole(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  role: ScreenRole,
  on: boolean,
): DashboardPackage {
  return updateFile(dashboardPackage, fileName, (file) => {
    const screens = file.dashboard.Screens ?? [];
    const screen = screens[screenIndex];
    if (screen === undefined || (screen[role] ?? false) === on) return file;
    return withScreenMetadata(
      withScreens(file, screens.with(screenIndex, { ...screen, [role]: on })),
    );
  });
}

/** A missing `AllowOverlays` allows them. */
export function setAllowOverlays(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  on: boolean,
): DashboardPackage {
  return updateScreen(dashboardPackage, fileName, screenIndex, (screen) =>
    (screen.AllowOverlays ?? true) === on ? screen : { ...screen, AllowOverlays: on },
  );
}

export function setScreenBackgroundColor(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  color: string,
): DashboardPackage {
  return updateScreen(dashboardPackage, fileName, screenIndex, (screen) =>
    screen.BackgroundColor === color ? screen : { ...screen, BackgroundColor: color },
  );
}

/** `name` is an `Images` descriptor's; null takes the image away. */
export function setScreenBackgroundImage(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  name: string | null,
): DashboardPackage {
  return updateScreen(dashboardPackage, fileName, screenIndex, (screen) => {
    if (name !== null) {
      return screen.Background === name ? screen : { ...screen, Background: name };
    }
    if (screen.Background === undefined) return screen;
    const kept = { ...screen };
    delete kept.Background;
    return kept;
  });
}

/** A missing limit is 0. */
export function setScreenLimit(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  key: ScreenLimitKey,
  value: number,
): DashboardPackage {
  return updateScreen(dashboardPackage, fileName, screenIndex, (screen) =>
    (screen[key] ?? 0) === value ? screen : { ...screen, [key]: value },
  );
}

/** Null removes the formula's key; an empty text is what SimHub writes for none. */
export function setScreenExpression(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  key: ScreenFormulaKey,
  text: string | null,
): DashboardPackage {
  return updateScreen(dashboardPackage, fileName, screenIndex, (screen) => {
    const formula: Formula | undefined = screen[key];
    if (text === null) {
      if (formula === undefined) return screen;
      const kept = { ...screen };
      Reflect.deleteProperty(kept, key);
      return kept;
    }
    return (formula?.Expression ?? '') === text
      ? screen
      : { ...screen, [key]: { ...formula, Expression: text } };
  });
}

/** What a screen's `BackgroundLayerScreenId` or `ForegroundLayerScreenId` names. */
export type AttachedLayer =
  | { readonly state: 'none' }
  | { readonly state: 'missing'; readonly id: string }
  | { readonly state: 'found'; readonly screenIndex: number };

export function attachedLayer(
  screens: readonly Screen[],
  screen: Screen,
  layer: LayerKind,
): AttachedLayer {
  const id = screen[LAYER_ID_KEYS[layer]];
  if (id === undefined) return { state: 'none' };
  const screenIndex = screens.findIndex((other) => other.ScreenId === id);
  return screenIndex < 0 ? { state: 'missing', id } : { state: 'found', screenIndex };
}

/**
 * Makes the screen use the one at `layerIndex` as its layer, or none with null. A layer screen
 * without a `ScreenId` of its own (missing, or an earlier screen's) gets `newId`.
 */
export function setAttachedLayer(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  layer: LayerKind,
  layerIndex: number | null,
  newId: string,
): DashboardPackage {
  const key = LAYER_ID_KEYS[layer];
  return updateFile(dashboardPackage, fileName, (file) => {
    const screens = [...(file.dashboard.Screens ?? [])];
    const screen = screens[screenIndex];
    if (screen === undefined) return file;
    if (layerIndex === null) {
      if (screen[key] === undefined) return file;
      const kept = { ...screen };
      Reflect.deleteProperty(kept, key);
      screens[screenIndex] = kept;
      return withScreens(file, screens);
    }
    const chosen = screens[layerIndex];
    if (chosen === undefined) return file;
    let id = chosen.ScreenId;
    if (id === undefined || screens.findIndex((other) => other.ScreenId === id) !== layerIndex) {
      id = newId;
      screens[layerIndex] = { ...chosen, ScreenId: id };
    }
    if (screen[key] === id) return file;
    screens[screenIndex] = { ...screen, [key]: id };
    return withScreens(file, screens);
  });
}

/**
 * Whether some widget item showing the widget file `fileName` applies its screen roles and screen
 * formulas (docs/format/simhub-item-model.md, "Widgets in a frame"). A bound flag may be either.
 */
export function widgetRolesApply(dashboardPackage: DashboardPackage, fileName: string): boolean {
  const { main, widgets } = dashboardPackage;
  const applies = (item: Item): boolean => {
    if (item.kind === 'WidgetItem') {
      const { FileName, Bindings, EnableScreenRolesAndActivation, FreezePageChanges } = item.props;
      return (
        widgetFileNamed(widgets, FileName)?.fileName === fileName &&
        (EnableScreenRolesAndActivation === true ||
          Bindings?.['EnableScreenRolesAndActivation'] !== undefined) &&
        (FreezePageChanges !== true || Bindings?.['FreezePageChanges'] !== undefined)
      );
    }
    return isContainer(item) && childItems(item).some(applies);
  };
  return [main, ...widgets].some((file) =>
    (file.dashboard.Screens ?? []).some((screen) => (screen.Items ?? []).some(applies)),
  );
}

function withScreens(file: DashboardFile, Screens: Screen[]): DashboardFile {
  return { ...file, dashboard: { ...file.dashboard, Screens } };
}
