// Setting one setting of a screen, or of the dashboard or a widget file.
import { nearestName } from '../formula/reference-search';
import { writableFormula, type Edited, type Fields, type Refusal } from '../model/change-data';
import type { DashboardFile, DashboardPackage, Screen } from '../model/dashboard';
import { dashboardSetting, setDashboardSetting } from '../model/dashboard-settings';
import { detachedNotice } from '../model/edit-screens';
import { dashboardNameProblem } from '../model/new-dashboard';
import {
  screenKind,
  setAllowOverlays,
  setAttachedLayer,
  setScreenBackgroundColor,
  setScreenBackgroundImage,
  setScreenExpression,
  setScreenKind,
  setScreenLimit,
  setScreenRole,
  widgetRolesApply,
  type ScreenFormulaKey,
} from '../model/screen-settings';
import { locateScreen } from '../model/show-dashboard';
import { pictureInFile, plainValue } from './change-setting';
import { withLineEndingsOf } from './line-endings';
import {
  COVERED_BACKGROUND,
  FILE_SETTINGS,
  NO_LAYERS_IN_WIDGET,
  SCREEN_SETTINGS,
  whyWithoutEffect,
  type ScreenSetting,
} from './screen-setting-table';
import { formulaMode } from './variable-mode';

function named<Setting extends { readonly key: string }>(
  settings: readonly Setting[],
  key: unknown,
  of: string,
): Setting | Refusal {
  if (typeof key !== 'string') return { error: 'Expected a setting name.' };
  const keys = settings.map((setting) => setting.key);
  const near = nearestName(key, keys);
  return (
    settings.find((setting) => setting.key === key) ?? {
      error: `Unknown setting ${key} of a ${of}. ${near ? `Did you mean ${near}?` : `Expected: ${keys.join(', ')}.`}`,
    }
  );
}

export function changeScreenSetting(
  pkg: DashboardPackage,
  file: DashboardFile,
  screenIndex: number,
  data: Fields,
  allowErrors: boolean,
): Edited | Refusal {
  const { fileName } = file;
  const screen = file.dashboard.Screens?.[screenIndex];
  if (!screen) return { error: 'No such screen.' };
  const setting = named(SCREEN_SETTINGS, data.setting, 'screen');
  if ('error' in setting) return setting;
  const { key } = setting;
  if (Object.hasOwn(data, 'value') === Object.hasOwn(data, 'formula'))
    return { error: 'Give exactly one of value or formula.' };
  if ((setting.control === 'formula') !== Object.hasOwn(data, 'formula'))
    return {
      error:
        setting.control === 'formula' ? `${key}: expected a formula.` : `${key}: expected a value.`,
    };
  const isMain = file === pkg.main;
  // An item that applies the roles of a widget may still follow, so without one it is a warning.
  const refusal = whyWithoutEffect(key, screen, isMain, true);
  if (refusal) return { error: `${key}: ${refusal}` };
  const edited = write(pkg, file, screenIndex, screen, setting, data, allowErrors);
  if ('error' in edited) return edited;

  const notes = [whyWithoutEffect(key, screen, isMain, isMain || widgetRolesApply(pkg, fileName))];
  if (key === 'Kind' && !isMain && data.value !== 'normal') notes.push(NO_LAYERS_IN_WIDGET);
  if (setting.control === 'colour' || setting.control === 'image')
    notes.push(isMain && screen.BackgroundLayerScreenId !== undefined ? COVERED_BACKGROUND : null);
  const place = `${fileName} › screen ${String(screenIndex)} › ${key}`;
  return {
    ...edited,
    warnings: [
      ...(edited.warnings ?? []),
      ...notes.flatMap((note) => (note === null ? [] : [`${place}: ${note}`])),
    ],
  };
}

function write(
  pkg: DashboardPackage,
  file: DashboardFile,
  index: number,
  screen: Screen,
  setting: ScreenSetting,
  data: Fields,
  allowErrors: boolean,
): Edited | Refusal {
  const { fileName } = file;
  switch (setting.control) {
    case 'formula':
      return writeFormula(pkg, fileName, index, screen, setting.key, data.formula, allowErrors);
    case 'screen': {
      const { key, layer } = setting;
      const screens = file.dashboard.Screens ?? [];
      const chosen = data.value === null ? null : locateScreen(screens, data.value);
      if (chosen !== null) {
        if (typeof chosen !== 'number')
          return { error: `${key}: ${chosen.error} Use null for none.` };
        const other = screens[chosen];
        if (!other || screenKind(other) !== layer)
          return {
            error: `${key}: screen ${JSON.stringify(data.value)} is not a ${layer} screen. Set its Kind to ${layer} first.`,
          };
      }
      const newId = crypto.randomUUID();
      return {
        dashboardPackage: setAttachedLayer(pkg, fileName, index, layer, chosen, newId),
      };
    }
    case 'choice': {
      const kind = setting.options.find(({ value }) => value === data.value)?.value;
      if (!kind)
        return {
          error: `${setting.key}: expected ${setting.options.map(({ value }) => value).join(', ')}.`,
        };
      const change = setScreenKind(pkg, fileName, index, kind);
      const notice = detachedNotice(change, fileName, index);
      return { dashboardPackage: change.dashboardPackage, warnings: notice ? [notice] : [] };
    }
    default: {
      const value = plainValue(setting, data.value);
      if (typeof value === 'object') return value;
      return writeValue(pkg, fileName, index, setting, value);
    }
  }
}

type PlainSetting = Extract<
  ScreenSetting,
  { readonly control: 'switch' | 'number' | 'colour' | 'image' }
>;

function writeValue(
  pkg: DashboardPackage,
  fileName: string,
  index: number,
  setting: PlainSetting,
  value: string | number | boolean,
): Edited | Refusal {
  switch (setting.control) {
    case 'switch':
      return {
        dashboardPackage:
          setting.key === 'AllowOverlays'
            ? setAllowOverlays(pkg, fileName, index, value === true)
            : setScreenRole(pkg, fileName, index, setting.key, value === true),
      };
    case 'number':
      return {
        dashboardPackage: setScreenLimit(pkg, fileName, index, setting.key, Number(value)),
      };
    case 'colour':
      return { dashboardPackage: setScreenBackgroundColor(pkg, fileName, index, String(value)) };
    case 'image': {
      const picture = pictureInFile(pkg, fileName, String(value));
      if (picture === null)
        return { dashboardPackage: setScreenBackgroundImage(pkg, fileName, index, null) };
      if ('error' in picture) return picture;
      const { dashboardPackage, name } = picture;
      return {
        dashboardPackage: setScreenBackgroundImage(dashboardPackage, fileName, index, name),
      };
    }
  }
}

function writeFormula(
  pkg: DashboardPackage,
  fileName: string,
  index: number,
  screen: Screen,
  key: ScreenFormulaKey,
  formula: unknown,
  allowErrors: boolean,
): Edited | Refusal {
  const written = screen[key];
  if (formulaMode(written) !== 'formula') return { error: 'Only NCalc formulas can be edited.' };
  const text = formula === null ? '' : writableFormula(formula, allowErrors);
  if (typeof text !== 'string') return text;
  const lines = withLineEndingsOf(text, written?.Expression ?? '');
  return { dashboardPackage: setScreenExpression(pkg, fileName, index, key, lines) };
}

export function changeFileSetting(
  pkg: DashboardPackage,
  file: DashboardFile,
  data: Fields,
): Edited | Refusal {
  const { fileName } = file;
  const setting = named(FILE_SETTINGS, data.setting, 'dashboard or widget file');
  if ('error' in setting) return setting;
  const { key } = setting;
  const value = plainValue(setting, data.value);
  if (typeof value === 'object') return value;
  if (key === 'Width' || key === 'Height')
    return { dashboardPackage: setDashboardSetting(pkg, fileName, key, Number(value)) };
  const text = String(value);
  if (key === 'Title') {
    if (file !== pkg.main)
      return { error: 'Title: a widget is called like its file. Use renameWidget.' };
    const problem = dashboardNameProblem(text);
    if (problem) return { error: `Title: ${problem}` };
  }
  return {
    dashboardPackage: setDashboardSetting(
      pkg,
      fileName,
      key,
      key === 'Description' ? withLineEndingsOf(text, dashboardSetting(file, key)) : text,
    ),
  };
}
