// What a binding may target on each item kind and sub-object, and the CLR type it converts to:
// docs/format/simhub-item-model.md, "Bindings" (bindable types, guesses marked there).
import type {
  ArcGaugeItemProps,
  BorderStyle,
  ButtonItemProps,
  EllipseItemProps,
  GradientItemProps,
  GroupItemProps,
  ImageItemProps,
  Item,
  JsonObject,
  LayerProps,
  LinearGaugeItemProps,
  MarginStyle,
  PaddingStyle,
  RectangleItemProps,
  TextItemProps,
  WidgetItemProps,
} from '../model/dashboard';

/** The six types SimHub binds. */
export type PropertyType = 'string' | 'int' | 'double' | 'bool' | 'Color' | 'Brush';

/** `unbindable`: the property exists but has another type (enum, struct, sub-object, list). */
export type TargetType = PropertyType | 'unbindable';

/** The types a declared key can take, so a table entry can't disagree with the model. */
type TargetFor<Value> = [NonNullable<Value>] extends [boolean]
  ? 'bool' | 'unbindable'
  : [NonNullable<Value>] extends [number]
    ? 'int' | 'double' | 'unbindable'
    : [NonNullable<Value>] extends [string]
      ? 'string' | 'Color' | 'unbindable'
      : [NonNullable<Value>] extends [JsonObject]
        ? 'Brush' | 'unbindable'
        : 'unbindable';

/** Every declared key of `Props` except the type marker, the bindings and the editor's lock. */
type Targets<Props> = {
  readonly [
    Key in Exclude<Extract<keyof Props, string>, '$type' | 'Bindings' | 'IsFreezed'>
  ]-?: TargetFor<Props[Key]>;
};

const ITEM = {
  Name: 'string',
  Visible: 'bool',
  Opacity: 'double',
  Rotation: 'double',
  BlurRadius: 'double',
  BlinkEnabled: 'bool',
  BlinkDelay: 'int',
  BlinkPhasisInverted: 'bool',
  RenderingSkip: 'int',
  MinimumRefreshIntervalMS: 'double',
} as const;

const DRAWABLE = {
  ...ITEM,
  Left: 'double',
  Top: 'double',
  Width: 'double',
  Height: 'double',
  SkewAngleX: 'double',
  SkewAngleY: 'double',
  BackgroundColor: 'Color',
  BorderStyle: 'unbindable',
} as const;

const TEXT_ITEM: Targets<TextItemProps> = {
  ...DRAWABLE,
  Text: 'string',
  TextColor: 'Color',
  Font: 'string',
  FontSize: 'double',
  FontWeight: 'unbindable',
  FontStyle: 'unbindable',
  HorizontalAlignment: 'unbindable',
  VerticalAlignment: 'unbindable',
  TextPadding: 'unbindable',
  TextWrapping: 'unbindable',
  ShadowDepth: 'int',
  ShadowBlur: 'int',
  ShadowColor: 'Color',
  ShadowDirection: 'double',
  TextMask: 'string',
  UseMonospacedText: 'bool',
  CharWidth: 'double',
  SpecialCharsWidth: 'double',
  SpecialChars: 'string',
};

const RECTANGLE_ITEM: Targets<RectangleItemProps> = DRAWABLE;

const ELLIPSE_ITEM: Targets<EllipseItemProps> = {
  ...DRAWABLE,
  FillColor: 'Color',
  EllipseColor: 'Color',
  EllipseThickness: 'double',
  EllipseBackgroundImage: 'string',
};

const IMAGE_ITEM: Targets<ImageItemProps> = {
  ...DRAWABLE,
  Image: 'string',
  AutoSize: 'bool',
  AutoSizeScale: 'double',
};

const LAYER: Targets<LayerProps> = {
  ...ITEM,
  Group: 'bool',
  Repetitions: 'int',
  RepeatTopOffset: 'double',
  RepeatLeftOffset: 'double',
  Childrens: 'unbindable',
};

const GROUP_ITEM: Targets<GroupItemProps> = {
  ...DRAWABLE,
  ChildsPositioning: 'unbindable',
  ChildsPositioningAlignment: 'unbindable',
  GroupPadding: 'unbindable',
  ChildsMargin: 'unbindable',
  ChildAlignmentHorizontal: 'unbindable',
  ChildAlignmentVertical: 'unbindable',
  Childrens: 'unbindable',
};

const BUTTON_ITEM: Targets<ButtonItemProps> = {
  ...GROUP_ITEM,
  IsEnabled: 'bool',
  PressedOpacity: 'int',
  DisabledOpacity: 'int',
  Image: 'string',
  PressedImage: 'string',
  AutoSize: 'bool',
  AutoSizeScale: 'double',
  ButtonStyle: 'unbindable',
  TriggerAction: 'string',
  TriggerSimHubInputName: 'string',
  TriggerControlMapperRoleName: 'string',
  SimulateKey: 'bool',
  SimulatedKey: 'unbindable',
  SimulatedKeyV2: 'unbindable',
};

const GRADIENT_ITEM: Targets<GradientItemProps> = { ...DRAWABLE, Color: 'Brush' };

const LINEAR_GAUGE_ITEM: Targets<LinearGaugeItemProps> = {
  ...DRAWABLE,
  AutoSize: 'bool',
  PAW: 'double',
  Value: 'double',
  Minimum: 'double',
  Maximum: 'double',
  GaugeColor: 'Color',
  AlternateGaugeColor: 'Color',
  UseAlternateStyle: 'bool',
  GaugeOrientation: 'unbindable',
  GaugeAlignment: 'unbindable',
  GaugeImage: 'string',
  BackgroundImage: 'string',
  Steps: 'int',
};

const ARC_GAUGE_ITEM: Targets<ArcGaugeItemProps> = {
  ...DRAWABLE,
  Value: 'double',
  SweepMinValue: 'double',
  SweepMaxValue: 'double',
  SweepStartAngle: 'double',
  SweepAngle: 'double',
  SweepAngleCounterClockWise: 'bool',
  ArcThickness: 'double',
  SweepColor: 'Color',
  SweepBackgroundColor: 'Color',
  UseEllipse: 'bool',
  SweepRangeSteps: 'double',
  CompleteCircleEnabled: 'bool',
  CompleteCircleColor: 'Color',
};

const WIDGET_ITEM: Targets<WidgetItemProps> = {
  ...DRAWABLE,
  FileName: 'string',
  InitialScreenIndex: 'int',
  AutoSize: 'bool',
  FreezePageChanges: 'bool',
  EnableScreenRolesAndActivation: 'bool',
  Variables: 'unbindable',
};

const BORDER_STYLE: Targets<BorderStyle> = {
  BorderColor: 'Color',
  BorderTop: 'int',
  BorderBottom: 'int',
  BorderLeft: 'int',
  BorderRight: 'int',
  RadiusTopLeft: 'int',
  RadiusTopRight: 'int',
  RadiusBottomLeft: 'int',
  RadiusBottomRight: 'int',
};

const PADDING_STYLE: Targets<PaddingStyle> = {
  PaddingTop: 'int',
  PaddingBottom: 'int',
  PaddingLeft: 'int',
  PaddingRight: 'int',
};

const MARGIN_STYLE: Targets<MarginStyle> = {
  MarginTop: 'int',
  MarginBottom: 'int',
  MarginLeft: 'int',
  MarginRight: 'int',
};

export type TargetTable = ReadonlyMap<string, TargetType>;

function table(targets: Readonly<Record<string, TargetType>>): TargetTable {
  return new Map(Object.entries(targets));
}

export const ITEM_TARGETS: Readonly<Record<Exclude<Item['kind'], 'Opaque'>, TargetTable>> = {
  TextItem: table(TEXT_ITEM),
  RectangleItem: table(RECTANGLE_ITEM),
  EllipseItem: table(ELLIPSE_ITEM),
  ImageItem: table(IMAGE_ITEM),
  Layer: table(LAYER),
  GroupItem: table(GROUP_ITEM),
  ButtonItem: table(BUTTON_ITEM),
  GradientItem: table(GRADIENT_ITEM),
  LinearGaugeItem: table(LINEAR_GAUGE_ITEM),
  ArcGaugeItem: table(ARC_GAUGE_ITEM),
  WidgetItem: table(WIDGET_ITEM),
};

export const BORDER_STYLE_TARGETS = table(BORDER_STYLE);
export const PADDING_STYLE_TARGETS = table(PADDING_STYLE);
export const MARGIN_STYLE_TARGETS = table(MARGIN_STYLE);
