// The settings of a screen and of a dashboard file, with their types and limits, for their panels and
// for simdash. The settings of items are in setting-table.ts.
import type { Screen } from '../model/dashboard';
import type { DashboardSettingKey } from '../model/dashboard-settings';
import { MAX_DASHBOARD_SIZE } from '../model/new-dashboard';
import {
  KIND_NAMES,
  ROLE_NAMES,
  screenKind,
  type LayerKind,
  type ScreenFormulaKey,
  type ScreenKind,
  type ScreenLimitKey,
  type ScreenRole,
} from '../model/screen-settings';
import type { Control, NumberControl } from './setting-table';

export const SCREEN_KINDS = (['normal', 'overlay', 'background', 'foreground'] as const).map(
  (value) => ({ value, label: KIND_NAMES[value] }),
);

const fromZero = (integer: boolean): NumberControl => ({
  control: 'number',
  min: 0,
  max: Infinity,
  integer,
});

export type ScreenLimit = NumberControl & { readonly key: ScreenLimitKey; readonly label: string };

export const SCREEN_FORMULA_NAMES: Record<ScreenFormulaKey, string> = {
  ScreenEnabledExpression: 'On/off formula',
  OverlayTriggerExpression: 'Trigger formula',
};

export const SCREEN_LIMITS = {
  RenderingSkip: { key: 'RenderingSkip', label: 'Skipped frames', ...fromZero(true) },
  MinimumRefreshIntervalMS: {
    key: 'MinimumRefreshIntervalMS',
    label: 'Minimum time (ms)',
    ...fromZero(false),
  },
  OverlayMinDuration: {
    key: 'OverlayMinDuration',
    label: 'Shortest time (s)',
    ...fromZero(true),
  },
  OverlayMaxDuration: {
    key: 'OverlayMaxDuration',
    label: 'Longest time (s), 0 for no limit',
    ...fromZero(true),
  },
} satisfies Record<ScreenLimitKey, ScreenLimit>;

/** `control` tells them apart; `Kind` and the attached screens have no key of that name in the file. */
export type ScreenSetting = { readonly label: string } & (
  | {
      readonly key: 'Kind';
      readonly control: 'choice';
      readonly options: readonly { readonly value: ScreenKind; readonly label: string }[];
    }
  | { readonly key: ScreenRole | 'AllowOverlays'; readonly control: 'switch' }
  | { readonly key: ScreenFormulaKey; readonly control: 'formula' }
  | {
      readonly key: 'BackgroundScreen' | 'ForegroundScreen';
      readonly control: 'screen';
      readonly layer: LayerKind;
    }
  | { readonly key: 'BackgroundColor'; readonly control: 'colour' }
  | { readonly key: 'Background'; readonly control: 'image' }
  | ScreenLimit
);

export type ScreenSettingKey = ScreenSetting['key'];

export const SCREEN_SETTINGS: readonly ScreenSetting[] = [
  {
    key: 'Kind',
    label: 'Kind',
    control: 'choice',
    options: SCREEN_KINDS,
  },
  ...ROLE_NAMES.map(({ role, label }) => ({
    key: role,
    label: `Shows when: ${label}`,
    control: 'switch' as const,
  })),
  {
    key: 'ScreenEnabledExpression',
    label: SCREEN_FORMULA_NAMES.ScreenEnabledExpression,
    control: 'formula',
  },
  {
    key: 'OverlayTriggerExpression',
    label: SCREEN_FORMULA_NAMES.OverlayTriggerExpression,
    control: 'formula',
  },
  SCREEN_LIMITS.OverlayMinDuration,
  SCREEN_LIMITS.OverlayMaxDuration,
  { key: 'AllowOverlays', label: 'Overlays may cover it', control: 'switch' },
  {
    key: 'BackgroundScreen',
    label: 'Background screen',
    control: 'screen',
    layer: 'background',
  },
  {
    key: 'ForegroundScreen',
    label: 'Foreground screen',
    control: 'screen',
    layer: 'foreground',
  },
  { key: 'BackgroundColor', label: 'Background', control: 'colour' },
  { key: 'Background', label: 'Image', control: 'image' },
  SCREEN_LIMITS.RenderingSkip,
  SCREEN_LIMITS.MinimumRefreshIntervalMS,
];

export type FileSetting = Control & { readonly key: DashboardSettingKey; readonly label: string };

export const FILE_SIZE: NumberControl = {
  control: 'number',
  min: 1,
  max: MAX_DASHBOARD_SIZE,
  integer: true,
};

export const FILE_SETTINGS: readonly FileSetting[] = [
  { key: 'Title', label: 'Name', control: 'text' },
  { key: 'Author', label: 'Author', control: 'text' },
  { key: 'Description', label: 'Description', control: 'lines' },
  { key: 'Width', label: 'Width', ...FILE_SIZE },
  { key: 'Height', label: 'Height', ...FILE_SIZE },
  { key: 'BackgroundColor', label: 'Background', control: 'colour' },
];

export const SCREEN_NAME_RULE = 'A screen needs a name.';

export const NO_LAYERS_IN_WIDGET =
  'A widget draws no overlay, background or foreground screens. Roles never pick such a screen.';

export const COVERED_BACKGROUND =
  "While the background screen is drawn, this screen's own background colour and image are not.";

/**
 * Why the setting does nothing on the screen; null when it acts (docs/decisions/0021). `roles` says
 * whether roles and the on/off formula have an effect in the file.
 */
export function whyWithoutEffect(
  key: ScreenSettingKey,
  screen: Screen,
  isMain: boolean,
  roles: boolean,
): string | null {
  const kind = screenKind(screen);
  const normal = kind === 'normal';
  const onlyNormal = normal ? null : `It acts on a normal screen only, and this one is ${kind}.`;
  const noRoles = roles
    ? null
    : 'Roles and the on/off formula work in a widget only when its item has EnableScreenRolesAndActivation on. No item showing this file does.';
  switch (key) {
    case 'Kind':
      return normal ? noRoles : null;
    case 'InGameScreen':
    case 'PitScreen':
    case 'IdleScreen':
      return onlyNormal ?? noRoles;
    case 'ScreenEnabledExpression':
      return noRoles;
    case 'OverlayTriggerExpression':
    case 'OverlayMinDuration':
    case 'OverlayMaxDuration':
      if (!isMain) return NO_LAYERS_IN_WIDGET;
      return screen.IsOverlayLayer === true
        ? null
        : `It acts on an overlay only, and this screen is ${kind}. Set Kind to overlay first.`;
    case 'BackgroundColor':
    case 'Background':
      return onlyNormal;
    case 'BackgroundScreen':
    case 'ForegroundScreen':
    case 'AllowOverlays':
      return isMain ? onlyNormal : NO_LAYERS_IN_WIDGET;
    case 'RenderingSkip':
    case 'MinimumRefreshIntervalMS':
      return null;
  }
}
