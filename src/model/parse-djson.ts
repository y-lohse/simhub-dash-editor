// How parsed JSON becomes the model (classification, invalid values, Opaque):
// docs/decisions/0005-model-representation.md.
import { strFromU8 } from 'fflate';
import {
  INVALID_VALUES,
  type ArcGaugeItemProps,
  type Binding,
  type Bindings,
  type BorderStyle,
  type ButtonItemProps,
  type ColorGradientBindingProps,
  type Dashboard,
  type DashboardMetadata,
  type DashboardVariable,
  type DashboardVariables,
  type DrawableItemProps,
  type EllipseItemProps,
  type Formula,
  type FormulaBindingProps,
  type GradientItemProps,
  type GroupItemProps,
  type ImageDescriptor,
  type ImageItemProps,
  type InvalidValue,
  type Item,
  type ItemBaseProps,
  type JsonObject,
  type JsonValue,
  type LayerProps,
  type LinearGaugeItemProps,
  type MarginStyle,
  type PaddingStyle,
  type RectangleItemProps,
  type Screen,
  type SimulatedKey,
  type TextItemProps,
  type WidgetItemProps,
} from './dashboard';
import { withNewId } from './item-identity';
import { asNewScreen } from './screen-identity';
import { asNewVariable } from './variable-identity';

export type JsonFileErrorKind = 'not-json' | 'legacy-format';

export type JsonFileResult<T> =
  | { ok: true; value: T; warnings: string[] }
  | { ok: false; error: { kind: JsonFileErrorKind; message: string } };

/** Reads a `.djson` file (current format only, decision 0003). */
export function parseDjson(bytes: Uint8Array, fileName: string): JsonFileResult<Dashboard> {
  const json = readJsonObject(bytes);
  if (json === undefined) {
    return fail('not-json', `"${fileName}" cannot be read: it is not a JSON object.`);
  }
  if (usesReferenceTracking(json)) {
    return fail(
      'legacy-format',
      `"${fileName}" uses the format of SimHub versions before 9.9, which this editor does not ` +
        'support.',
    );
  }
  const ctx = newContext(fileName);
  const numericKeys = integerLikeKeys(json);
  conform<Dashboard>(json, DASHBOARD_SHAPE, ctx);
  return { ok: true, value: json, warnings: finish(ctx, numericKeys) };
}

/** Reads a `.djson.metadata` sidecar. */
export function parseMetadata(
  bytes: Uint8Array,
  fileName: string,
): JsonFileResult<DashboardMetadata> {
  const json = readJsonObject(bytes);
  if (json === undefined) {
    return fail('not-json', `"${fileName}" cannot be read: it is not a JSON object.`);
  }
  const ctx = newContext(fileName);
  const numericKeys = integerLikeKeys(json);
  conform<DashboardMetadata>(json, METADATA_SHAPE, ctx);
  return { ok: true, value: json, warnings: finish(ctx, numericKeys) };
}

function fail(
  kind: JsonFileErrorKind,
  message: string,
): { ok: false; error: { kind: JsonFileErrorKind; message: string } } {
  return { ok: false, error: { kind, message } };
}

function readJsonObject(bytes: Uint8Array): JsonObject | undefined {
  const text = strFromU8(bytes);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.startsWith('\uFEFF') ? text.slice(1) : text);
  } catch {
    return undefined;
  }
  return isJsonValue(parsed) && isJsonObject(parsed) ? parsed : undefined;
}

function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return true;
  if (Array.isArray(value)) return value.every(isJsonValue);
  return typeof value === 'object' && Object.values(value).every(isJsonValue);
}

function isJsonObject(value: JsonValue): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function usesReferenceTracking(value: JsonValue): boolean {
  if (Array.isArray(value)) return value.some(usesReferenceTracking);
  if (!isJsonObject(value)) return false;
  return (
    ['$id', '$ref', '$values'].some((key) => Object.hasOwn(value, key)) ||
    Object.values(value).some(usesReferenceTracking)
  );
}

function integerLikeKeys(value: JsonValue): string[] {
  if (Array.isArray(value)) return value.flatMap(integerLikeKeys);
  if (!isJsonObject(value)) return [];
  return [
    ...Object.keys(value).filter((key) => /^(0|[1-9]\d*)$/.test(key)),
    ...Object.values(value).flatMap(integerLikeKeys),
  ];
}

interface Context {
  file: string;
  /** Where in the file we are, e.g. `screen "Main" › item "Speed"`; empty at the root. */
  location: string;
  warnings: string[];
  /** Count of Opaque items per `$type` (`undefined` when it is missing or not a string). */
  opaqueItems: Map<string | undefined, number>;
  /** Count of Opaque bindings per `Mode`, written as JSON. */
  opaqueBindings: Map<string, number>;
}

function newContext(file: string): Context {
  return { file, location: '', warnings: [], opaqueItems: new Map(), opaqueBindings: new Map() };
}

function inside(ctx: Context, place: string): Context {
  return { ...ctx, location: ctx.location === '' ? place : `${ctx.location} › ${place}` };
}

function warn(ctx: Context, message: string): void {
  ctx.warnings.push(`${ctx.file}${ctx.location === '' ? '' : ` (${ctx.location})`}: ${message}`);
}

/** The warnings collected in `ctx`, with the per-file summaries added. */
function finish(ctx: Context, numericKeys: string[]): string[] {
  const warnings = [...ctx.warnings];
  for (const [type, count] of ctx.opaqueItems) {
    const what = type === undefined ? 'with no item type' : `of type "${shortTypeName(type)}"`;
    warnings.push(
      `${ctx.file}: ${plural(count, 'item')} ${what} cannot be edited or drawn yet; kept unchanged.`,
    );
  }
  for (const [mode, count] of ctx.opaqueBindings) {
    warnings.push(
      `${ctx.file}: ${plural(count, 'binding')} with Mode ${mode} cannot be edited or evaluated; kept unchanged.`,
    );
  }
  if (numericKeys.length > 0) {
    warnings.push(
      `${ctx.file}: keys ${[...new Set(numericKeys)].map((key) => `"${key}"`).join(', ')} look like numbers; ` +
        'their position inside their object will not be kept on export.',
    );
  }
  return warnings;
}

function plural(count: number, noun: string): string {
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`;
}

const SIMHUB_TYPE =
  /^SimHub\.Plugins\.OutputPlugins\.GraphicalDash\.Models\.(.+), SimHub\.Plugins$/;

function shortTypeName(type: string): string {
  return SIMHUB_TYPE.exec(type)?.[1] ?? type;
}

/** What each declared key may hold, by the name its shape table uses. */
interface ValueTypes {
  string: string;
  number: number;
  boolean: boolean;
  stringOrNull: string | null;
  object: JsonObject;
  formula: Formula;
  bindings: Bindings;
  borderStyle: BorderStyle;
  paddingStyle: PaddingStyle;
  marginStyle: MarginStyle;
  simulatedKey: SimulatedKey;
  items: Item[];
  variables: DashboardVariables;
  variableList: DashboardVariable[];
  screens: Screen[];
  images: ImageDescriptor[];
  metadata: DashboardMetadata;
}

type ValueName = keyof ValueTypes;

// The usual exact type-equality check: unlike mutual assignability, it tells apart two object
// types whose keys are all optional.
/* eslint-disable @typescript-eslint/no-unnecessary-type-parameters -- X is how the check works */
type Equals<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;
/* eslint-enable @typescript-eslint/no-unnecessary-type-parameters */

type ValueNameOf<V> = {
  [N in ValueName]: Equals<ValueTypes[N], V> extends true ? N : never;
}[ValueName];

/**
 * One entry per declared key of `T` (except the classifying ones), naming the value it holds.
 * Derived from `T`, so a table that disagrees with the type does not compile.
 */
type Shape<T> = {
  readonly [K in Exclude<Extract<keyof T, string>, '$type' | 'Mode'>]-?: ValueNameOf<
    Exclude<T[K], undefined>
  >;
};

const DESCRIPTIONS: Record<ValueName, string> = {
  string: 'a string',
  number: 'a number',
  boolean: 'true or false',
  stringOrNull: 'a string or null',
  object: 'an object',
  formula: 'an object',
  bindings: 'an object',
  borderStyle: 'an object',
  paddingStyle: 'an object',
  marginStyle: 'an object',
  simulatedKey: 'an object',
  items: 'a list of objects',
  variables: 'an object',
  variableList: 'a list of objects',
  screens: 'a list of objects',
  images: 'a list of objects',
  metadata: 'an object',
};

/** Each returns `undefined` when the value has the wrong JSON type. */
const CONVERTERS: {
  [N in ValueName]: (value: JsonValue, ctx: Context) => ValueTypes[N] | undefined;
} = {
  string: (value) => (typeof value === 'string' ? value : undefined),
  number: (value) => (typeof value === 'number' ? value : undefined),
  boolean: (value) => (typeof value === 'boolean' ? value : undefined),
  stringOrNull: (value) => (value === null || typeof value === 'string' ? value : undefined),
  object: (value) => (isJsonObject(value) ? value : undefined),
  formula: (value, ctx) => conformed<Formula>(value, FORMULA_SHAPE, ctx),
  bindings: (value, ctx) => {
    if (!isJsonObject(value)) return undefined;
    convertBindings(value, ctx);
    return value;
  },
  borderStyle: (value, ctx) => conformed<BorderStyle>(value, BORDER_STYLE_SHAPE, ctx),
  paddingStyle: (value, ctx) => conformed<PaddingStyle>(value, PADDING_STYLE_SHAPE, ctx),
  marginStyle: (value, ctx) => conformed<MarginStyle>(value, MARGIN_STYLE_SHAPE, ctx),
  simulatedKey: (value, ctx) => conformed<SimulatedKey>(value, SIMULATED_KEY_SHAPE, ctx),
  items: (value, ctx) =>
    listOf(value, (raw, index) =>
      withNewId(parseItem(raw, inside(ctx, label('item', raw, index)))),
    ),
  variables: (value, ctx) => conformed<DashboardVariables>(value, VARIABLES_SHAPE, ctx),
  variableList: (value, ctx) =>
    listOf(value, (raw, index) => {
      const variable = inside(ctx, label('variable', raw, index, 'VariableName'));
      conform<DashboardVariable>(raw, VARIABLE_SHAPE, variable);
      return asNewVariable(raw);
    }),
  screens: (value, ctx) =>
    listOf(value, (raw, index) => {
      conform<Screen>(raw, SCREEN_SHAPE, inside(ctx, label('screen', raw, index)));
      return asNewScreen(raw);
    }),
  images: (value, ctx) =>
    listOf(value, (raw, index) => {
      conform<ImageDescriptor>(raw, IMAGE_SHAPE, inside(ctx, label('image', raw, index)));
      return raw;
    }),
  metadata: (value, ctx) => conformed<DashboardMetadata>(value, METADATA_SHAPE, ctx),
};

function label(kind: string, raw: JsonObject, index: number, nameKey = 'Name'): string {
  const name = raw[nameKey];
  return typeof name === 'string' && name !== ''
    ? `${kind} "${name}"`
    : `${kind} ${String(index + 1)}`;
}

/** A list whose elements are all objects, converted; `undefined` for anything else. */
function listOf<T>(
  value: JsonValue,
  convert: (raw: JsonObject, index: number) => T,
): T[] | undefined {
  if (!Array.isArray(value) || !value.every(isJsonObject)) return undefined;
  return value.map(convert);
}

function conformed<T>(value: JsonValue, shape: Shape<T>, ctx: Context): T | undefined {
  if (!isJsonObject(value)) return undefined;
  conform<T>(value, shape, ctx);
  return value;
}

/**
 * Converts `raw` into `T` in place: declared keys holding the wrong JSON type are removed and
 * recorded under `INVALID_VALUES`; nested model objects are converted. Undeclared keys and the key
 * order are left as they are.
 */
function conform<T>(raw: JsonObject, shape: Shape<T>, ctx: Context): asserts raw is JsonObject & T {
  const target: Record<string, unknown> = raw;
  const valueNames: Partial<Record<string, ValueName>> = shape;
  const invalid: InvalidValue[] = [];
  let precedingKey: string | null = null;
  for (const [key, value] of Object.entries(raw)) {
    const name = Object.hasOwn(shape, key) ? valueNames[key] : undefined;
    if (name !== undefined) {
      const converted = CONVERTERS[name](value, ctx);
      if (converted === undefined) {
        invalid.push({ key, value, precedingKey });
        Reflect.deleteProperty(target, key);
        warn(ctx, `"${key}" should be ${DESCRIPTIONS[name]}, not ${preview(value)}; ignored.`);
      } else {
        target[key] = converted;
      }
    }
    precedingKey = key;
  }
  if (invalid.length > 0) Object.assign(raw, { [INVALID_VALUES]: invalid });
}

function preview(value: JsonValue): string {
  const text = JSON.stringify(value);
  return text.length > 40 ? `${text.slice(0, 37)}...` : text;
}

/** Bindings are keyed by property name, so every value must be a binding object. */
function convertBindings(raw: JsonObject, ctx: Context): asserts raw is JsonObject & Bindings {
  const target: Record<string, unknown> = raw;
  const invalid: InvalidValue[] = [];
  let precedingKey: string | null = null;
  for (const [key, value] of Object.entries(raw)) {
    if (isJsonObject(value)) {
      target[key] = parseBinding(value, inside(ctx, `binding "${key}"`));
    } else {
      invalid.push({ key, value, precedingKey });
      Reflect.deleteProperty(target, key);
      warn(ctx, `binding "${key}" should be an object, not ${preview(value)}; ignored.`);
    }
    precedingKey = key;
  }
  if (invalid.length > 0) Object.assign(raw, { [INVALID_VALUES]: invalid });
}

function parseBinding(raw: JsonObject, ctx: Context): Binding {
  const mode = raw['Mode'];
  if (mode === 2) {
    conform<FormulaBindingProps>(raw, FORMULA_BINDING_SHAPE, ctx);
    return { kind: 'Formula', props: raw };
  }
  if (mode === 4) {
    conform<ColorGradientBindingProps>(raw, COLOR_GRADIENT_BINDING_SHAPE, ctx);
    return { kind: 'ColorGradient', props: raw };
  }
  const key = mode === undefined ? '(none)' : JSON.stringify(mode);
  ctx.opaqueBindings.set(key, (ctx.opaqueBindings.get(key) ?? 0) + 1);
  return { kind: 'Opaque', props: raw };
}

const ITEM_KINDS = [
  'TextItem',
  'RectangleItem',
  'EllipseItem',
  'ImageItem',
  'Layer',
  'GroupItem',
  'ButtonItem',
  'GradientItem',
  'LinearGaugeItem',
  'ArcGaugeItem',
  'WidgetItem',
] as const;

type ItemKind = (typeof ITEM_KINDS)[number];

const KIND_BY_TYPE = new Map<string, ItemKind>(
  ITEM_KINDS.map((kind) => [
    `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${kind}, SimHub.Plugins`,
    kind,
  ]),
);

function parseItem(raw: JsonObject, ctx: Context): Item {
  const type = raw['$type'];
  const kind = typeof type === 'string' ? KIND_BY_TYPE.get(type) : undefined;
  // Each case's `$type` was matched against SimHubTypeName<kind> by KIND_BY_TYPE.
  switch (kind) {
    case 'TextItem':
      conform<TextItemProps>(raw, TEXT_ITEM_SHAPE, ctx);
      return { kind, props: raw };
    case 'RectangleItem':
      conform<RectangleItemProps>(raw, DRAWABLE_SHAPE, ctx);
      return { kind, props: raw };
    case 'EllipseItem':
      conform<EllipseItemProps>(raw, ELLIPSE_ITEM_SHAPE, ctx);
      return { kind, props: raw };
    case 'ImageItem':
      conform<ImageItemProps>(raw, IMAGE_ITEM_SHAPE, ctx);
      return { kind, props: raw };
    case 'Layer':
      conform<LayerProps>(raw, LAYER_SHAPE, ctx);
      return { kind, props: raw };
    case 'GroupItem':
      conform<GroupItemProps>(raw, GROUP_ITEM_SHAPE, ctx);
      return { kind, props: raw };
    case 'ButtonItem':
      conform<ButtonItemProps>(raw, BUTTON_ITEM_SHAPE, ctx);
      return { kind, props: raw };
    case 'GradientItem':
      conform<GradientItemProps>(raw, GRADIENT_ITEM_SHAPE, ctx);
      return { kind, props: raw };
    case 'LinearGaugeItem':
      conform<LinearGaugeItemProps>(raw, LINEAR_GAUGE_ITEM_SHAPE, ctx);
      return { kind, props: raw };
    case 'ArcGaugeItem':
      conform<ArcGaugeItemProps>(raw, ARC_GAUGE_ITEM_SHAPE, ctx);
      return { kind, props: raw };
    case 'WidgetItem':
      conform<WidgetItemProps>(raw, WIDGET_ITEM_SHAPE, ctx);
      return { kind, props: raw };
    case undefined: {
      const key = typeof type === 'string' ? type : undefined;
      ctx.opaqueItems.set(key, (ctx.opaqueItems.get(key) ?? 0) + 1);
      return { kind: 'Opaque', props: raw };
    }
  }
}

const FORMULA_SHAPE: Shape<Formula> = {
  Expression: 'string',
  PreExpression: 'string',
  Interpreter: 'number',
};

const FORMULA_BINDING_SHAPE: Shape<FormulaBindingProps> = {
  Formula: 'formula',
  FormatString: 'string',
};

const COLOR_GRADIENT_BINDING_SHAPE: Shape<ColorGradientBindingProps> = {
  Formula: 'formula',
  StartColor: 'string',
  StartColorValue: 'number',
  EnableMiddleColor: 'boolean',
  MiddleColor: 'string',
  MiddleColorValue: 'number',
  EndColor: 'string',
  EndColorValue: 'number',
};

const BORDER_STYLE_SHAPE: Shape<BorderStyle> = {
  BorderColor: 'string',
  BorderTop: 'number',
  BorderBottom: 'number',
  BorderLeft: 'number',
  BorderRight: 'number',
  RadiusTopLeft: 'number',
  RadiusTopRight: 'number',
  RadiusBottomLeft: 'number',
  RadiusBottomRight: 'number',
  Bindings: 'bindings',
};

const PADDING_STYLE_SHAPE: Shape<PaddingStyle> = {
  PaddingTop: 'number',
  PaddingBottom: 'number',
  PaddingLeft: 'number',
  PaddingRight: 'number',
  Bindings: 'bindings',
};

const MARGIN_STYLE_SHAPE: Shape<MarginStyle> = {
  MarginTop: 'number',
  MarginBottom: 'number',
  MarginLeft: 'number',
  MarginRight: 'number',
  Bindings: 'bindings',
};

const SIMULATED_KEY_SHAPE: Shape<SimulatedKey> = {
  KeyCode: 'number',
  Win: 'boolean',
  Ctrl: 'boolean',
  Alt: 'boolean',
  Shift: 'boolean',
};

const ITEM_BASE_SHAPE = {
  Name: 'string',
  IsFreezed: 'boolean',
  Visible: 'boolean',
  Opacity: 'number',
  Rotation: 'number',
  BlurRadius: 'number',
  BlinkEnabled: 'boolean',
  BlinkDelay: 'number',
  BlinkPhasisInverted: 'boolean',
  RenderingSkip: 'number',
  MinimumRefreshIntervalMS: 'number',
  Bindings: 'bindings',
} as const satisfies Shape<ItemBaseProps<string>>;

const DRAWABLE_SHAPE = {
  ...ITEM_BASE_SHAPE,
  Left: 'number',
  Top: 'number',
  Width: 'number',
  Height: 'number',
  SkewAngleX: 'number',
  SkewAngleY: 'number',
  BackgroundColor: 'string',
  BorderStyle: 'borderStyle',
} as const satisfies Shape<DrawableItemProps<string>>;

const TEXT_ITEM_SHAPE: Shape<TextItemProps> = {
  ...DRAWABLE_SHAPE,
  Text: 'string',
  TextColor: 'string',
  Font: 'string',
  FontSize: 'number',
  FontWeight: 'string',
  FontStyle: 'string',
  HorizontalAlignment: 'number',
  VerticalAlignment: 'number',
  TextPadding: 'paddingStyle',
  TextWrapping: 'number',
  ShadowDepth: 'number',
  ShadowBlur: 'number',
  ShadowColor: 'string',
  ShadowDirection: 'number',
  TextMask: 'string',
  UseMonospacedText: 'boolean',
  CharWidth: 'number',
  SpecialCharsWidth: 'number',
  SpecialChars: 'string',
};

const ELLIPSE_ITEM_SHAPE: Shape<EllipseItemProps> = {
  ...DRAWABLE_SHAPE,
  FillColor: 'string',
  EllipseColor: 'string',
  EllipseThickness: 'number',
  EllipseBackgroundImage: 'string',
};

const IMAGE_ITEM_SHAPE: Shape<ImageItemProps> = {
  ...DRAWABLE_SHAPE,
  Image: 'string',
  AutoSize: 'boolean',
  AutoSizeScale: 'number',
};

/** Every key of an ImageItem that the model declares. */
export const IMAGE_ITEM_KEYS: ReadonlySet<string> = new Set([
  '$type',
  ...Object.keys(IMAGE_ITEM_SHAPE),
]);

const LAYER_SHAPE: Shape<LayerProps> = {
  ...ITEM_BASE_SHAPE,
  Group: 'boolean',
  Repetitions: 'number',
  RepeatTopOffset: 'number',
  RepeatLeftOffset: 'number',
  Childrens: 'items',
};

const GROUP_ITEM_SHAPE: Shape<GroupItemProps> = {
  ...DRAWABLE_SHAPE,
  ChildsPositioning: 'number',
  ChildsPositioningAlignment: 'number',
  GroupPadding: 'paddingStyle',
  ChildsMargin: 'marginStyle',
  ChildAlignmentHorizontal: 'number',
  ChildAlignmentVertical: 'number',
  Childrens: 'items',
};

const BUTTON_ITEM_SHAPE: Shape<ButtonItemProps> = {
  ...GROUP_ITEM_SHAPE,
  IsEnabled: 'boolean',
  PressedOpacity: 'number',
  DisabledOpacity: 'number',
  Image: 'string',
  PressedImage: 'string',
  AutoSize: 'boolean',
  AutoSizeScale: 'number',
  ButtonStyle: 'number',
  TriggerAction: 'string',
  TriggerSimHubInputName: 'string',
  TriggerControlMapperRoleName: 'string',
  SimulateKey: 'boolean',
  SimulatedKey: 'number',
  SimulatedKeyV2: 'simulatedKey',
};

const GRADIENT_ITEM_SHAPE: Shape<GradientItemProps> = {
  ...DRAWABLE_SHAPE,
  Color: 'object',
};

const LINEAR_GAUGE_ITEM_SHAPE: Shape<LinearGaugeItemProps> = {
  ...DRAWABLE_SHAPE,
  AutoSize: 'boolean',
  PAW: 'number',
  Value: 'number',
  Minimum: 'number',
  Maximum: 'number',
  GaugeColor: 'string',
  AlternateGaugeColor: 'string',
  UseAlternateStyle: 'boolean',
  GaugeOrientation: 'number',
  GaugeAlignment: 'number',
  GaugeImage: 'string',
  BackgroundImage: 'string',
  Steps: 'number',
};

const ARC_GAUGE_ITEM_SHAPE: Shape<ArcGaugeItemProps> = {
  ...DRAWABLE_SHAPE,
  Value: 'number',
  SweepMinValue: 'number',
  SweepMaxValue: 'number',
  SweepStartAngle: 'number',
  SweepAngle: 'number',
  SweepAngleCounterClockWise: 'boolean',
  ArcThickness: 'number',
  SweepColor: 'string',
  SweepBackgroundColor: 'string',
  UseEllipse: 'boolean',
  SweepRangeSteps: 'number',
  CompleteCircleEnabled: 'boolean',
  CompleteCircleColor: 'string',
};

const WIDGET_ITEM_SHAPE: Shape<WidgetItemProps> = {
  ...DRAWABLE_SHAPE,
  FileName: 'string',
  InitialScreenIndex: 'number',
  AutoSize: 'boolean',
  FreezePageChanges: 'boolean',
  EnableScreenRolesAndActivation: 'boolean',
  Variables: 'variables',
};

const VARIABLE_SHAPE: Shape<DashboardVariable> = {
  VariableName: 'string',
  ValueExpression: 'formula',
  EvaluateOnlyOnce: 'boolean',
  EvaluateBeforeScreenRoles: 'boolean',
  OverrideWithParentDashboardVariableWhenAvailable: 'boolean',
};

const VARIABLES_SHAPE: Shape<DashboardVariables> = {
  DashboardVariables: 'variableList',
};

const SCREEN_SHAPE: Shape<Screen> = {
  Name: 'string',
  ScreenId: 'string',
  InGameScreen: 'boolean',
  IdleScreen: 'boolean',
  PitScreen: 'boolean',
  IsOverlayLayer: 'boolean',
  IsBackgroundLayer: 'boolean',
  IsForegroundLayer: 'boolean',
  AllowOverlays: 'boolean',
  BackgroundLayerScreenId: 'string',
  ForegroundLayerScreenId: 'string',
  ScreenEnabledExpression: 'formula',
  OverlayTriggerExpression: 'formula',
  OverlayMinDuration: 'number',
  OverlayMaxDuration: 'number',
  BackgroundColor: 'string',
  Background: 'string',
  RenderingSkip: 'number',
  MinimumRefreshIntervalMS: 'number',
  Items: 'items',
};

const IMAGE_SHAPE: Shape<ImageDescriptor> = {
  Name: 'string',
  Extension: 'string',
  Width: 'number',
  Height: 'number',
  Length: 'number',
  MD5: 'string',
};

const METADATA_SHAPE: Shape<DashboardMetadata> = {
  Title: 'stringOrNull',
  Author: 'stringOrNull',
  Description: 'stringOrNull',
  Category: 'stringOrNull',
  SimHubVersion: 'string',
  Width: 'number',
  Height: 'number',
};

const DASHBOARD_SHAPE: Shape<Dashboard> = {
  Variables: 'variables',
  Id: 'string',
  BaseWidth: 'number',
  BaseHeight: 'number',
  BackgroundColor: 'string',
  Screens: 'screens',
  Images: 'images',
  Metadata: 'metadata',
};

/**
 * Undeclared keys that get no warning (docs/format/simhub-item-model.md, "Undeclared ImageItem
 * keys").
 */
const UNREPORTED_KEYS: ReadonlySet<string> = new Set([
  'Sid',
  'Id',
  'OriginalName',
  'Behavior',
  'IsEffectiveDelayConstrainer',
]);

export function unknownImageKeys(props: ImageItemProps): string[] {
  return Object.keys(props).filter((key) => !IMAGE_ITEM_KEYS.has(key) && !UNREPORTED_KEYS.has(key));
}
