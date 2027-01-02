import { nearestName } from '../formula/reference-search';
import { toButtonAction, withAction, withSimulatedKey } from '../model/button-item';
import {
  fields,
  formulaProblem,
  unexpected,
  type Fields,
  type Edited,
  type Refusal,
} from '../model/change-data';
import { formatColor, parseTypedColor, parseColor } from '../model/color';
import type { DashboardPackage, Item } from '../model/dashboard';
import {
  startingScale,
  withColourScale,
  withScaleSettings,
  withoutColourScale,
} from '../model/edit-colour-scale';
import { updateItem } from '../model/edit-dashboard';
import { withFormatString } from '../model/edit-formula';
import { imageInFile, listImages } from '../model/edit-images';
import {
  GRADIENT_DIRECTIONS,
  MIN_GRADIENT_STOPS,
  readGradient,
  withBrush,
  withDirection,
  withNewStop,
  withoutStop,
  withStop,
  type EditableStop,
} from '../model/gradient';
import { itemFormula, withItemFormula, withoutItemFormula } from '../model/item-formulas';
import { passedName, receivedValues } from '../model/received-values';
import { widgetCycle, widgetFileNamed, withWidgetFile } from '../model/widget-files';
import { isValueOf } from './field-value';
import { isBindable, isColourSetting, takesFormat } from './formula-target';
import { pressedSimulatedKey } from './key-names';
import { withLineEndingsOf } from './line-endings';
import { newStep, removeSettings, writeStep, type EditedItem } from './setting-step';
import { SETTINGS, settingType, type Setting } from './setting-table';

export function changeSetting(
  pkg: DashboardPackage,
  target: EditedItem,
  data: Fields,
  allowErrors: boolean,
): Edited | Refusal {
  const {
    item,
    location: { fileName, screenIndex, path },
  } = target;
  const { setting: key, value } = data;
  if (typeof key !== 'string') return { error: 'Expected a setting name.' };
  const settings = SETTINGS.filter((setting) => setting.kinds.includes(item.kind));
  const setting = settings.find((setting) => setting.key === key);
  const widget =
    item.kind === 'WidgetItem' ? widgetFileNamed(pkg.widgets, item.props.FileName) : undefined;
  const passed = passedName(key);
  const received =
    item.kind === 'WidgetItem' &&
    passed !== null &&
    receivedValues(item, widget).received.some(
      (entry) => entry.name.toLowerCase() === passed.toLowerCase(),
    );
  if (!setting && !received) {
    const near = nearestName(
      key,
      settings.map((setting) => setting.key),
    );
    return { error: `Unknown setting ${item.kind}.${key}.${near ? ` Did you mean ${near}?` : ''}` };
  }
  const replace = (next: Item | Refusal): Edited | Refusal =>
    'error' in next
      ? next
      : { dashboardPackage: updateItem(pkg, fileName, screenIndex, path, () => next) };
  if (Object.hasOwn(data, 'value') === Object.hasOwn(data, 'formula'))
    return { error: 'Give exactly one of value or formula.' };
  if ('formula' in data) {
    if (setting && !isBindable(item.kind, setting.key))
      return { error: `${item.kind}.${key} cannot take a formula.` };
    return replace(bind(item, key, data, allowErrors));
  }
  if (!setting || 'format' in data || 'scale' in data)
    return { error: `${key}: expected a formula.` };
  if (setting.control === 'gradient') return replace(gradient(item, value));
  if (setting.control === 'action') return replace(action(item, value));
  if (!isValueOf(setting, value)) return wrong(setting);
  switch (setting.control) {
    case 'number':
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < setting.min ||
        value > setting.max ||
        (setting.integer && !Number.isInteger(value))
      )
        return wrong(setting);
      break;
    case 'switch':
      break;
    case 'choice':
    case 'weight':
      if (!setting.options.some((option) => !option.disabled && option.value === value))
        return wrong(setting);
      break;
    case 'colour': {
      const colour = parseTypedColor(String(value));
      if (!colour) return { error: `${key}: expected #AARRGGBB or #RRGGBB.` };
      return {
        dashboardPackage: writeStep(newStep(), pkg, [target], [setting], () => formatColor(colour)),
      };
    }
    case 'widgetFile': {
      const chosen = widgetFileNamed(pkg.widgets, String(value));
      if (!chosen || item.kind !== 'WidgetItem')
        return { error: `No widget file "${String(value)}".` };
      if (widgetCycle(pkg.widgets, fileName, chosen.fileName))
        return { error: 'A widget cannot contain itself.' };
      return replace(withWidgetFile(item, fileName, chosen.fileName, pkg.widgets));
    }
    case 'screen':
      if (
        typeof value !== 'number' ||
        !Number.isInteger(value) ||
        !widget?.dashboard.Screens?.[value]
      )
        return { error: `${key}: expected an index of a screen in the chosen widget.` };
      break;
    case 'image': {
      if (value === '' || value === 'None')
        return { dashboardPackage: removeSettings(pkg, [target], [setting], true) };
      const matches = listImages(pkg).filter((image) => image.name === value);
      const image = matches.find((one) => one.files.includes(fileName)) ?? matches[0];
      if (!image?.bytes) return { error: `No picture "${String(value)}".` };
      if (matches.length > 1 && !image.files.includes(fileName))
        return { error: `Ambiguous picture "${image.name}".` };
      const prepared = imageInFile(pkg, fileName, image);
      return {
        dashboardPackage: writeStep(
          newStep(),
          prepared.dashboardPackage,
          [target],
          [setting],
          () => prepared.name,
        ),
      };
    }
  }
  return {
    dashboardPackage: writeStep(newStep(), pkg, [target], [setting], (own) => {
      if (setting.control === 'lines') return withLineEndingsOf(String(value), String(own ?? ''));
      if (setting.control === 'text' && value === '') return setting.blank ?? '';
      return value;
    }),
  };
}

function wrong(setting: Setting): Refusal {
  return {
    error: `${setting.key}: expected ${setting.control === 'switch' ? 'boolean' : settingType(setting, true)}.`,
  };
}

function bind(
  item: Item,
  key: string,
  { formula, format, scale }: Fields,
  allowErrors: boolean,
): Item | Refusal {
  if (formula === null && format === undefined && scale === undefined)
    return withoutItemFormula(item, key);
  if (typeof formula !== 'string' || !formula.trim())
    return { error: 'Expected a non-empty formula string, or null to remove it.' };
  const before = itemFormula(item, key);
  if (before?.kind === 'Opaque' || (before?.props.Formula?.Interpreter ?? 0) !== 0)
    return { error: `${key}: remove the unsupported formula before adding NCalc.` };
  const error = formulaProblem(formula, allowErrors);
  if (error) return error;
  const next = withItemFormula(
    item,
    key,
    withLineEndingsOf(formula, before?.props.Formula?.Expression ?? ''),
  );
  if (format !== undefined) {
    if (typeof format !== 'string' || !takesFormat(next, key) || scale !== undefined)
      return { error: 'A format string needs a text formula.' };
    return withFormatString(next, key, format);
  }
  if (scale === undefined) return next;
  if (!isColourSetting(item.kind, key)) return { error: 'A colour scale needs a colour setting.' };
  if (scale === null) return withoutColourScale(next, key);
  const defaults = startingScale(null);
  if (!fields(scale)) return { error: 'Expected a colour scale object.' };
  for (const [name, value] of Object.entries(scale)) {
    const original: unknown = Reflect.get(defaults, name);
    if (
      !Object.hasOwn(defaults, name) ||
      typeof value !== typeof original ||
      (typeof value === 'number' && !Number.isFinite(value)) ||
      (typeof value === 'string' && !parseColor(value))
    )
      return { error: `Invalid colour scale setting ${name}.` };
  }
  return before?.kind === 'ColorGradient'
    ? withScaleSettings(next, key, scale)
    : withColourScale(next, key, { ...defaults, ...scale });
}

function action(item: Item, value: unknown): Item | Refusal {
  if (item.kind !== 'ButtonItem') return { error: 'Expected a button.' };
  if (typeof value === 'string') {
    const action = toButtonAction(value);
    if (value === action) return withAction(item, action);
  }
  if (fields(value)) {
    const extra = unexpected(value, ['KeyCode', 'Ctrl', 'Shift', 'Alt', 'Win']);
    if (extra) return extra;
    const { KeyCode, Ctrl = false, Shift = false, Alt = false, Win = false } = value;
    if (
      typeof KeyCode === 'number' &&
      Number.isInteger(KeyCode) &&
      KeyCode > 0 &&
      KeyCode <= 255 &&
      typeof Ctrl === 'boolean' &&
      typeof Shift === 'boolean' &&
      typeof Alt === 'boolean' &&
      typeof Win === 'boolean'
    ) {
      const key = pressedSimulatedKey({
        keyCode: KeyCode,
        ctrlKey: Ctrl,
        shiftKey: Shift,
        altKey: Alt,
        metaKey: Win,
      });
      if (key) return withSimulatedKey(withAction(item, 'key'), key);
    }
  }
  return {
    error:
      'Expected none, simhub, input, role, key or a recorded key with KeyCode and boolean modifiers.',
  };
}

function gradient(item: Item, value: unknown): Item | Refusal {
  if (!fields(value) || item.kind !== 'GradientItem' || !item.props.Color)
    return { error: 'Expected a gradient with direction or stops.' };
  const extra = unexpected(value, ['direction', 'stops']);
  if (extra) return extra;
  const current = readGradient(item.props.Color);
  if ('problem' in current) return { error: current.problem };
  const { direction, stops } = value;
  if (direction !== undefined && !GRADIENT_DIRECTIONS.some((option) => option.label === direction))
    return {
      error: `Expected direction: ${GRADIENT_DIRECTIONS.map((option) => option.label).join(', ')}.`,
    };
  let color = item.props.Color;
  if (typeof direction === 'string') color = withDirection(color, direction);
  if (stops === undefined && direction !== undefined) return withBrush(item, () => color);
  if (!Array.isArray(stops) || stops.length < MIN_GRADIENT_STOPS)
    return { error: 'Expected at least two gradient stops.' };
  const parsed: EditableStop[] = [];
  for (const stop of stops) {
    if (
      !fields(stop) ||
      unexpected(stop, ['color', 'offset']) ||
      typeof stop.color !== 'string' ||
      typeof stop.offset !== 'number' ||
      !(stop.offset >= 0 && stop.offset <= 1)
    )
      return { error: 'Expected stops with color and offset from 0 to 1.' };
    const colour = parseTypedColor(stop.color);
    if (!colour) return { error: 'Invalid gradient stop color.' };
    parsed.push({ color: formatColor(colour), offset: stop.offset });
  }
  for (let i = current.stops.length; i < parsed.length; i++) color = withNewStop(color);
  for (let i = current.stops.length; i > parsed.length; i--) color = withoutStop(color, i - 1);
  return withBrush(item, () =>
    parsed.reduce((brush, stop, index) => withStop(brush, index, stop), color),
  );
}
