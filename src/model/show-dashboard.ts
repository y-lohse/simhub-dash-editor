import { indexIn } from './change-data';
import { dashboardSetting } from './dashboard-settings';
import { attachedLayer, screenKind, screenRoles } from './screen-settings';
import { isGroup, itemsWithPaths, SCREEN } from './containers';
import {
  INVALID_VALUES,
  type DashboardFile,
  type DashboardPackage,
  type Item,
  type Screen,
  type SimHubObject,
} from './dashboard';
import {
  ARC_GAUGE_ITEM_DEFAULTS,
  BORDER_STYLE_DEFAULTS,
  BUTTON_ITEM_DEFAULTS,
  DRAWABLE_ITEM_DEFAULTS,
  GROUP_ITEM_DEFAULTS,
  IMAGE_ITEM_DEFAULTS,
  LAYER_DEFAULTS,
  MARGIN_STYLE_DEFAULTS,
  PADDING_STYLE_DEFAULTS,
  TEXT_ITEM_DEFAULTS,
} from './defaults';
import { itemFormula } from './item-formulas';
import { countingValues, passedProperty } from './received-values';

type Located = { path: string; item: Item };
type Problem = { error: string };

export function findShownItem(screen: Screen, selector: string): Located | Problem {
  const items = itemsWithPaths(screen.Items ?? [], SCREEN);
  const byPath = items.find(({ path }) => path === selector);
  if (byPath) return byPath;
  const matches = items.filter(({ item }) => item.props.Name === selector);
  const [first] = matches;
  if (!first) return { error: `No item "${selector}" on screen "${screen.Name ?? '(unnamed)'}".` };
  if (matches.length === 1) return first;
  return {
    error: `Ambiguous item "${selector}". Use a path: ${matches.map(({ path }) => path).join(', ')}.`,
  };
}

// What a screen does without the key.
const SCREEN_DEFAULTS = {
  AllowOverlays: true,
  OverlayMinDuration: 0,
  OverlayMaxDuration: 0,
  BackgroundColor: '#00FFFFFF',
  Background: 'None',
  RenderingSkip: 0,
  MinimumRefreshIntervalMS: 0,
};

/** The settings that are not as on a new screen, as `setScreen` names them. */
function screenSettings(screens: Screen[], screen: Screen): Record<string, unknown> {
  const settings: Record<string, unknown> = {};
  for (const [key, layer] of [
    ['BackgroundScreen', 'background'],
    ['ForegroundScreen', 'foreground'],
  ] as const) {
    const attached = attachedLayer(screens, screen, layer);
    if (attached.state === 'found')
      settings[key] = screens[attached.screenIndex]?.Name ?? attached.screenIndex;
    else if (attached.state === 'missing') settings[key] = `missing screen ${attached.id}`;
  }
  for (const [key, usual] of Object.entries(SCREEN_DEFAULTS)) {
    const value: unknown = Reflect.get(screen, key);
    if (value !== undefined && value !== '' && value !== usual) settings[key] = value;
  }
  return settings;
}

const assignments = (settings: object) =>
  Object.entries(settings).map(([key, value]) => `${key}=${JSON.stringify(value)}`);

function overview(pkg: DashboardPackage, file: DashboardFile) {
  const { dashboard, fileName } = file;
  const screens = (dashboard.Screens ?? []).map((screen, index) => ({
    index,
    name: screen.Name ?? '(unnamed)',
    kind: screenKind(screen),
    roles: screenRoles(screen),
    formula: screen.ScreenEnabledExpression?.Expression ?? '',
    trigger: screen.OverlayTriggerExpression?.Expression ?? '',
    settings: screenSettings(dashboard.Screens ?? [], screen),
  }));
  const settings = Object.fromEntries(
    (['Title', 'Author', 'Description', 'BackgroundColor'] as const)
      .map((key) => [key, dashboardSetting(file, key)] as const)
      .filter(([, value]) => value !== ''),
  );
  const widgets = file === pkg.main ? pkg.widgets.map((widget) => widget.fileName) : null;
  const variables = dashboard.Variables?.DashboardVariables ?? [];
  const fonts = [...new Set(pkg.fonts.map(({ family, path }) => family ?? path))];
  const pictures = dashboard.Images ?? [];
  const data = {
    fileName,
    width: dashboard.BaseWidth,
    height: dashboard.BaseHeight,
    settings,
    screens,
    ...(widgets && { widgets }),
    variables,
    fonts,
    pictures,
  };
  const text = [
    `${fileName} ${String(data.width ?? '?')}×${String(data.height ?? '?')}`,
    ...assignments(settings),
    'Screens:',
    ...screens.map(
      ({ index, name, roles, formula, trigger, settings }) =>
        `${String(index)}: ${name} (${roles.join(', ') || 'No role'})${formula ? ` if ${formula}` : ''}${trigger ? ` trigger: ${trigger}` : ''}${assignments(
          settings,
        )
          .map((text) => ` ${text}`)
          .join('')}`,
    ),
    ...(widgets ? [`Widgets: ${widgets.join(', ')}`] : []),
    'Variables:',
    ...variables.map((v) => `${v.VariableName ?? '?'} = ${v.ValueExpression?.Expression ?? ''}`),
    `Fonts: ${fonts.join(', ')}`,
    `Pictures: ${pictures.map(({ Name }) => Name ?? '(unnamed)').join(', ')}`,
  ].join('\n');
  return { data, text };
}

function summary({ path, item }: Located) {
  const { props, kind } = item;
  const name = typeof props.Name === 'string' ? props.Name : '(unnamed)';
  const type = kind === 'Opaque' && typeof props.$type === 'string' ? props.$type : kind;
  const box =
    kind === 'Layer'
      ? null
      : [props.Left, props.Top, props.Width, props.Height].map((n) =>
          typeof n === 'number' ? n : null,
        );
  const formulas = typeof props.Bindings === 'object' ? Object.keys(props.Bindings ?? {}) : [];
  if (kind !== 'Opaque' && kind !== 'Layer') {
    const add = (prefix: string, bindings: object | undefined) => {
      for (const key of Object.keys(bindings ?? {})) formulas.push(`${prefix}.${key}`);
    };
    add('BorderStyle', props.BorderStyle?.Bindings);
    if (kind === 'TextItem') add('TextPadding', props.TextPadding?.Bindings);
    if (isGroup(item)) {
      add('GroupPadding', item.props.GroupPadding?.Bindings);
      add('ChildsMargin', item.props.ChildsMargin?.Bindings);
    }
    if (kind === 'WidgetItem') {
      for (const value of countingValues(item))
        formulas.push(passedProperty(value.VariableName ?? ''));
    }
  }
  return { path, name, type, box, formulas };
}

function row({ path, name, type, box, formulas }: ReturnType<typeof summary>) {
  const indent = '  '.repeat(path.split('.').length - 1);
  const bounds = box === null ? '' : ` [${box.map((n) => n ?? '?').join(',')}]`;
  const bound = formulas.length ? ` fx: ${formulas.join(', ')}` : '';
  return `${indent}${path} ${name} (${type})${bounds}${bound}`;
}

function settingsOf(item: Item) {
  if (item.kind === 'Opaque') {
    const settings = { ...item.props };
    delete settings['Bindings'];
    return settings;
  }
  const defaults = {
    TextItem: TEXT_ITEM_DEFAULTS,
    GroupItem: GROUP_ITEM_DEFAULTS,
    ButtonItem: BUTTON_ITEM_DEFAULTS,
    ImageItem: IMAGE_ITEM_DEFAULTS,
    ArcGaugeItem: ARC_GAUGE_ITEM_DEFAULTS,
    Layer: LAYER_DEFAULTS,
    RectangleItem: {},
    EllipseItem: {},
    GradientItem: {},
    LinearGaugeItem: {},
    WidgetItem: {},
  };
  const settings = new Map<string, unknown>();
  function include(prefix: string, base: object, props: SimHubObject = {}) {
    for (const [key, value] of Object.entries({ ...base, ...props })) {
      if (key !== '$type' && key !== 'Bindings' && key !== 'Childrens')
        settings.set(prefix + key, value);
    }
    for (const invalid of props[INVALID_VALUES] ?? [])
      settings.set(prefix + invalid.key, invalid.value);
  }
  const base = item.kind === 'Layer' ? {} : DRAWABLE_ITEM_DEFAULTS;
  include('', { ...base, ...defaults[item.kind] }, item.props);
  if (item.kind !== 'Layer') {
    settings.delete('BorderStyle');
    include('BorderStyle.', BORDER_STYLE_DEFAULTS, item.props.BorderStyle);
  }
  if (item.kind === 'TextItem') {
    settings.delete('TextPadding');
    include('TextPadding.', PADDING_STYLE_DEFAULTS, item.props.TextPadding);
  } else if (isGroup(item)) {
    settings.delete('GroupPadding');
    settings.delete('ChildsMargin');
    include('GroupPadding.', PADDING_STYLE_DEFAULTS, item.props.GroupPadding);
    include('ChildsMargin.', MARGIN_STYLE_DEFAULTS, item.props.ChildsMargin);
  }
  return Object.fromEntries(settings);
}

function detail(found: Located) {
  const info = summary(found);
  const settings = settingsOf(found.item);
  const { item } = found;
  const raw = item.kind === 'Opaque' ? item.props['Bindings'] : null;
  const formulas =
    raw !== null && typeof raw === 'object'
      ? raw
      : Object.fromEntries(info.formulas.map((key) => [key, itemFormula(item, key)?.props]));
  const text = [
    row(info),
    ...assignments(settings),
    ...Object.entries(formulas).map(([key, binding]) => `${key} fx: ${JSON.stringify(binding)}`),
  ].join('\n');
  return { data: { ...info, settings, formulas }, text };
}

export function showDashboard(
  pkg: DashboardPackage,
  screen: string | null,
  item: string | null,
  widget: string | null,
) {
  const file = widget === null ? pkg.main : pkg.widgets.find(({ fileName }) => fileName === widget);
  if (!file)
    return {
      error: `No widget "${widget ?? ''}". Widgets: ${pkg.widgets.map((w) => w.fileName).join(', ')}.`,
    };
  if (screen === null) {
    if (item !== null) return { error: 'Choose a screen with --screen before selecting an item.' };
    return overview(pkg, file);
  }
  const screens = file.dashboard.Screens ?? [];
  const matches = screenIndices(screens, screen);
  if (typeof matches === 'string') return { error: matches };
  const [index] = matches;
  const selected = index === undefined ? undefined : screens[index];
  if (!selected || matches.length > 1)
    return {
      error: `Ambiguous screen "${screen}". Use --screen with an index: ${matches.join(', ')}.`,
    };
  if (item !== null) {
    const found = findShownItem(selected, item);
    return 'error' in found ? found : detail(found);
  }
  const items = itemsWithPaths(selected.Items ?? [], SCREEN).map(summary);
  const name = selected.Name ?? '(unnamed)';
  return { data: { name, items }, text: [name, ...items.map(row)].join('\n') };
}

/** The one screen a change names by its name or index. */
export function locateScreen(screens: Screen[], wanted: unknown): number | Problem {
  const matches =
    typeof wanted === 'string'
      ? screenIndices(screens, wanted)
      : indexIn(wanted, screens)
        ? [wanted]
        : 'Expected a screen name or valid zero-based index.';
  if (typeof matches === 'string') return { error: matches };
  const [index] = matches;
  return index === undefined || matches.length !== 1
    ? {
        error: `Ambiguous screen ${JSON.stringify(wanted)}. Use an index: ${matches.join(', ')}.`,
      }
    : index;
}

export function screenIndices(screens: Screen[], wanted: string | null): number[] | string {
  const all = screens.map((_, index) => index);
  const selected = wanted === null ? all : all.filter((index) => screens[index]?.Name === wanted);
  if (wanted !== null && selected.length === 0) {
    if (/^\d+$/.test(wanted) && Number(wanted) < screens.length) return [Number(wanted)];
    const names = screens.map((screen, index) => `${String(index)}: ${screen.Name ?? '(unnamed)'}`);
    return `No screen "${wanted}". Screens: ${names.join(', ')}.`;
  }
  return selected;
}
