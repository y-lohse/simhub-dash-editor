// Representation rules (declared keys, undeclared keys, key order, optional keys, invalid values,
// Opaque):
// docs/decisions/0005-model-representation.md.

export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;

export interface JsonObject {
  [key: string]: JsonValue;
}

/** Symbol key of the values import removed because they had the wrong JSON type. */
export const INVALID_VALUES = Symbol('invalidValues');

export interface InvalidValue {
  key: string;
  value: JsonValue;
  /** The key it followed in the file; null when it was the first key. */
  precedingKey: string | null;
}

/** Every SimHub object the model types; see decision 0005 for the invalid values it carries. */
export interface SimHubObject {
  [INVALID_VALUES]?: InvalidValue[];
}

type SimHubTypeName<Name extends string> =
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${Name}, SimHub.Plugins`;

/**
 * Symbol key of the formula a rename rewrote into this one, and the text it wrote (`beforeRenames`).
 * Never exported.
 */
export const RENAMED_FROM = Symbol('renamedFrom');

export interface Formula extends SimHubObject {
  [RENAMED_FROM]?: { readonly formula: Formula; readonly expression: string };
  Expression?: string;
  PreExpression?: string;
  Interpreter?: number;
}

export interface FormulaBindingProps extends SimHubObject {
  Mode: 2;
  Formula?: Formula;
  FormatString?: string;
}

export interface ColorGradientBindingProps extends SimHubObject {
  Mode: 4;
  Formula?: Formula;
  StartColor?: string;
  StartColorValue?: number;
  EnableMiddleColor?: boolean;
  MiddleColor?: string;
  MiddleColorValue?: number;
  EndColor?: string;
  EndColorValue?: number;
}

/**
 * Symbol key of the number a binding added in the editor carries, so that the live state tells it
 * from one removed earlier from the same property. Never exported.
 */
export const ADDED_BINDING = Symbol('addedBinding');

export type Binding = { [ADDED_BINDING]?: number } & (
  | { kind: 'Formula'; props: FormulaBindingProps }
  | { kind: 'ColorGradient'; props: ColorGradientBindingProps }
  | { kind: 'Opaque'; props: JsonObject }
);

/** Keyed by the name of the bound property. */
export interface Bindings extends SimHubObject {
  [property: string]: Binding;
}

export interface BorderStyle extends SimHubObject {
  BorderColor?: string;
  BorderTop?: number;
  BorderBottom?: number;
  BorderLeft?: number;
  BorderRight?: number;
  RadiusTopLeft?: number;
  RadiusTopRight?: number;
  RadiusBottomLeft?: number;
  RadiusBottomRight?: number;
  Bindings?: Bindings;
}

export interface PaddingStyle extends SimHubObject {
  PaddingTop?: number;
  PaddingBottom?: number;
  PaddingLeft?: number;
  PaddingRight?: number;
  Bindings?: Bindings;
}

export interface MarginStyle extends SimHubObject {
  MarginTop?: number;
  MarginBottom?: number;
  MarginLeft?: number;
  MarginRight?: number;
  Bindings?: Bindings;
}

export interface ItemBaseProps<Name extends string> extends SimHubObject {
  $type: SimHubTypeName<Name>;
  Name?: string;
  IsFreezed?: boolean;
  Visible?: boolean;
  Opacity?: number;
  Rotation?: number;
  BlurRadius?: number;
  BlinkEnabled?: boolean;
  BlinkDelay?: number;
  BlinkPhasisInverted?: boolean;
  RenderingSkip?: number;
  MinimumRefreshIntervalMS?: number;
  Bindings?: Bindings;
}

export interface DrawableItemProps<Name extends string> extends ItemBaseProps<Name> {
  Left?: number;
  Top?: number;
  Width?: number;
  Height?: number;
  /** Degrees. */
  SkewAngleX?: number;
  SkewAngleY?: number;
  BackgroundColor?: string;
  BorderStyle?: BorderStyle;
}

export interface TextItemProps extends DrawableItemProps<'TextItem'> {
  Text?: string;
  TextColor?: string;
  Font?: string;
  FontSize?: number;
  FontWeight?: string;
  FontStyle?: string;
  HorizontalAlignment?: number;
  VerticalAlignment?: number;
  TextPadding?: PaddingStyle;
  TextWrapping?: number;
  ShadowDepth?: number;
  ShadowBlur?: number;
  ShadowColor?: string;
  ShadowDirection?: number;
  TextMask?: string;
  UseMonospacedText?: boolean;
  CharWidth?: number;
  SpecialCharsWidth?: number;
  SpecialChars?: string;
}

export type RectangleItemProps = DrawableItemProps<'RectangleItem'>;

export interface EllipseItemProps extends DrawableItemProps<'EllipseItem'> {
  FillColor?: string;
  EllipseColor?: string;
  EllipseThickness?: number;
  /** Name of an entry in the dashboard's `Images`. */
  EllipseBackgroundImage?: string;
}

export interface ImageItemProps extends DrawableItemProps<'ImageItem'> {
  /** Name of an entry in the dashboard's `Images`. */
  Image?: string;
  AutoSize?: boolean;
  AutoSizeScale?: number;
}

export interface LayerProps extends ItemBaseProps<'Layer'> {
  Group?: boolean;
  Repetitions?: number;
  RepeatTopOffset?: number;
  RepeatLeftOffset?: number;
  Childrens?: Item[];
}

/** An item that holds items and lays them out in its box: a group, and a button. */
export interface GroupProps<Name extends string> extends DrawableItemProps<Name> {
  ChildsPositioning?: number;
  ChildsPositioningAlignment?: number;
  GroupPadding?: PaddingStyle;
  ChildsMargin?: MarginStyle;
  ChildAlignmentHorizontal?: number;
  ChildAlignmentVertical?: number;
  Childrens?: Item[];
}

export type GroupItemProps = GroupProps<'GroupItem'>;

/** The key a button simulates: a Windows virtual-key code and the modifiers held with it. */
export interface SimulatedKey extends SimHubObject {
  KeyCode?: number;
  Win?: boolean;
  Ctrl?: boolean;
  Alt?: boolean;
  Shift?: boolean;
}

/** docs/format/simhub-item-model.md, ButtonItem. `Behavior` is undeclared. */
export interface ButtonItemProps extends GroupProps<'ButtonItem'> {
  IsEnabled?: boolean;
  PressedOpacity?: number;
  DisabledOpacity?: number;
  /** The `Name` of an `Images` descriptor, `library:…` for one of SimHub's own, or `None`. */
  Image?: string;
  PressedImage?: string;
  AutoSize?: boolean;
  AutoSizeScale?: number;
  ButtonStyle?: number;
  TriggerAction?: string;
  TriggerSimHubInputName?: string;
  TriggerControlMapperRoleName?: string;
  SimulateKey?: boolean;
  /** Where older files stored the key; current ones write 0. */
  SimulatedKey?: number;
  SimulatedKeyV2?: SimulatedKey;
}

export interface GradientItemProps extends DrawableItemProps<'GradientItem'> {
  /** A serialised WPF brush; see docs/format/simhub-item-model.md. */
  Color?: JsonObject;
}

export interface LinearGaugeItemProps extends DrawableItemProps<'LinearGaugeItem'> {
  AutoSize?: boolean;
  /** Length of the fill in px, as SimHub saved it; see docs/format/simhub-item-model.md. */
  PAW?: number;
  Value?: number;
  Minimum?: number;
  Maximum?: number;
  GaugeColor?: string;
  AlternateGaugeColor?: string;
  UseAlternateStyle?: boolean;
  GaugeOrientation?: number;
  GaugeAlignment?: number;
  /** The `Name` of an `Images` descriptor. */
  GaugeImage?: string;
  /** The `Name` of an `Images` descriptor, drawn under the fill. */
  BackgroundImage?: string;
  Steps?: number;
}

/** docs/format/simhub-item-model.md, ArcGaugeItem. The arcs SimHub saves next to these are undeclared. */
export interface ArcGaugeItemProps extends DrawableItemProps<'ArcGaugeItem'> {
  Value?: number;
  SweepMinValue?: number;
  SweepMaxValue?: number;
  /** Degrees. */
  SweepStartAngle?: number;
  SweepAngle?: number;
  SweepAngleCounterClockWise?: boolean;
  ArcThickness?: number;
  SweepColor?: string;
  SweepBackgroundColor?: string;
  UseEllipse?: boolean;
  SweepRangeSteps?: number;
  CompleteCircleEnabled?: boolean;
  CompleteCircleColor?: string;
}

export interface WidgetItemProps extends DrawableItemProps<'WidgetItem'> {
  FileName?: string;
  InitialScreenIndex?: number;
  AutoSize?: boolean;
  FreezePageChanges?: boolean;
  /** Whether the widget's screen roles and screen formulas apply. */
  EnableScreenRolesAndActivation?: boolean;
  Variables?: DashboardVariables;
}

/** Symbol key of an item's identity. */
export const ITEM_ID = Symbol('itemId');

export type ItemId = number;

interface ItemNode<Kind extends string, Props> {
  /**
   * The same through every edit, move, undo and redo, and never exported (decision 0007). Import and
   * `insertItems` give it; an item that is not in a dashboard yet has none.
   */
  readonly [ITEM_ID]?: ItemId;
  kind: Kind;
  props: Props;
}

export type TextItem = ItemNode<'TextItem', TextItemProps>;
export type RectangleItem = ItemNode<'RectangleItem', RectangleItemProps>;
export type EllipseItem = ItemNode<'EllipseItem', EllipseItemProps>;
export type ImageItem = ItemNode<'ImageItem', ImageItemProps>;
export type Layer = ItemNode<'Layer', LayerProps>;
export type GroupItem = ItemNode<'GroupItem', GroupItemProps>;
export type ButtonItem = ItemNode<'ButtonItem', ButtonItemProps>;
export type GradientItem = ItemNode<'GradientItem', GradientItemProps>;
export type LinearGaugeItem = ItemNode<'LinearGaugeItem', LinearGaugeItemProps>;
export type ArcGaugeItem = ItemNode<'ArcGaugeItem', ArcGaugeItemProps>;
export type WidgetItem = ItemNode<'WidgetItem', WidgetItemProps>;
/** An item whose `$type` is missing or not one we model. */
export type OpaqueItem = ItemNode<'Opaque', JsonObject>;

export type Item =
  | TextItem
  | RectangleItem
  | EllipseItem
  | ImageItem
  | Layer
  | GroupItem
  | ButtonItem
  | GradientItem
  | LinearGaugeItem
  | ArcGaugeItem
  | WidgetItem
  | OpaqueItem;

/** Symbol key of a variable's identity. */
export const VARIABLE_IDENTITY = Symbol('variableIdentity');

export interface DashboardVariable extends SimHubObject {
  /**
   * The same through every edit, move, undo and redo, and never exported (decision 0007). Import and
   * `addVariable` give it.
   */
  readonly [VARIABLE_IDENTITY]?: number;
  VariableName?: string;
  ValueExpression?: Formula;
  EvaluateOnlyOnce?: boolean;
  EvaluateBeforeScreenRoles?: boolean;
  OverrideWithParentDashboardVariableWhenAvailable?: boolean;
}

export interface DashboardVariables extends SimHubObject {
  DashboardVariables?: DashboardVariable[];
}

/** Symbol key of a screen's identity. */
export const SCREEN_IDENTITY = Symbol('screenIdentity');

export interface Screen extends SimHubObject {
  /** As `ITEM_ID`, for a screen; `ScreenId` may be missing or repeated. */
  readonly [SCREEN_IDENTITY]?: number;
  Name?: string;
  ScreenId?: string;
  InGameScreen?: boolean;
  IdleScreen?: boolean;
  PitScreen?: boolean;
  IsOverlayLayer?: boolean;
  IsBackgroundLayer?: boolean;
  IsForegroundLayer?: boolean;
  AllowOverlays?: boolean;
  /** The `ScreenId` of the screen drawn under this one (docs/format/simhub-item-model.md, "Overlay and layer screens"). */
  BackgroundLayerScreenId?: string;
  /** The `ScreenId` of the screen drawn over this one. */
  ForegroundLayerScreenId?: string;
  ScreenEnabledExpression?: Formula;
  OverlayTriggerExpression?: Formula;
  OverlayMinDuration?: number;
  OverlayMaxDuration?: number;
  BackgroundColor?: string;
  /** Name of an entry in the dashboard's `Images` (docs/format/simhub-item-model.md, "Drawing"). */
  Background?: string;
  RenderingSkip?: number;
  MinimumRefreshIntervalMS?: number;
  Items?: Item[];
}

/**
 * Symbol key of a descriptor the editor copied from another file (decision 0025). Never exported.
 */
export const COPIED_IMAGE = Symbol('copiedImage');

export interface CopiedImage {
  /** The file had no `Images` before the copy. */
  readonly addedList: boolean;
  /** The file had no `.ressources` before the copy. */
  readonly addedZip: boolean;
}

export interface ImageDescriptor extends SimHubObject {
  [COPIED_IMAGE]?: CopiedImage;
  Name?: string;
  Extension?: string;
  Width?: number;
  Height?: number;
  Length?: number;
  MD5?: string;
}

export interface DashboardMetadata extends SimHubObject {
  Title?: string | null;
  Author?: string | null;
  Description?: string | null;
  Category?: string | null;
  SimHubVersion?: string;
  Width?: number;
  Height?: number;
}

/** The root object of a `.djson` file. */
export interface Dashboard extends SimHubObject {
  Variables?: DashboardVariables;
  Id?: string;
  BaseWidth?: number;
  BaseHeight?: number;
  BackgroundColor?: string;
  Screens?: Screen[];
  Images?: ImageDescriptor[];
  Metadata?: DashboardMetadata;
}

export interface PackageFile {
  /**
   * Relative to the dashboard folder (or, for images, the entry name in the `.ressources` zip),
   * `/`-separated whatever the source used; see "Package layout" in docs/format/simhub-item-model.md.
   */
  path: string;
  bytes: Uint8Array;
}

export interface FontFile extends PackageFile {
  /** Read from the font's name table; null when the file could not be read as a font. */
  family: string | null;
}

/** Symbol key of a file's identity. */
export const FILE_IDENTITY = Symbol('fileIdentity');

export interface DashboardFile {
  /** As `ITEM_ID`, for a file, which keeps it when it is renamed. */
  readonly [FILE_IDENTITY]?: number;
  /** e.g. `Setting.djson`; sidecars are named after it. */
  fileName: string;
  dashboard: Dashboard;
  /** The `<fileName>.metadata` sidecar. */
  metadata: DashboardMetadata | null;
  /**
   * Entries of the `<fileName>.ressources` sidecar; null when there is none, or it is not a zip
   * (it is then kept in `otherFiles`). An empty list is an empty zip (docs/format/package.md).
   */
  images: PackageFile[] | null;
}

export interface DashboardPackage {
  folderName: string;
  /** Usually `<folderName>.djson`, not always (docs/format/package.md). */
  main: DashboardFile;
  widgets: DashboardFile[];
  /** `_SHFonts/*.ttf`. */
  fonts: FontFile[];
  /**
   * Every other file, kept byte for byte: thumbnails, previews, `.carclasses`, and `.djson` files
   * or sidecars that could not be read.
   */
  otherFiles: PackageFile[];
}
