// Representation rules (typed keys, untyped keys, key order, optional keys, Opaque):
// docs/decisions/0005-model-representation.md.

export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;

export interface JsonObject {
  [key: string]: JsonValue;
}

interface UntypedKeys {
  [key: string]: unknown;
}

type SimHubTypeName<Name extends string> =
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${Name}, SimHub.Plugins`;

export interface Formula extends UntypedKeys {
  Expression?: string;
  PreExpression?: string;
  Interpreter?: number;
}

export interface FormulaBindingProps extends UntypedKeys {
  Mode: 2;
  Formula?: Formula;
  FormatString?: string;
}

export interface ColorGradientBindingProps extends UntypedKeys {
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

export type Binding =
  | { kind: 'Formula'; props: FormulaBindingProps }
  | { kind: 'ColorGradient'; props: ColorGradientBindingProps }
  | { kind: 'Opaque'; props: JsonObject };

/** Keyed by the name of the bound property. */
export interface Bindings {
  [property: string]: Binding;
}

export interface BorderStyle extends UntypedKeys {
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

export interface TextPadding extends UntypedKeys {
  PaddingTop?: number;
  PaddingBottom?: number;
  PaddingLeft?: number;
  PaddingRight?: number;
  Bindings?: Bindings;
}

export interface ItemBaseProps<Name extends string> extends UntypedKeys {
  $type: SimHubTypeName<Name>;
  Name?: string;
  Visible?: boolean;
  Opacity?: number;
  Rotation?: number;
  BlinkEnabled?: boolean;
  BlinkDelay?: number;
  BlinkPhasisInverted?: boolean;
  Bindings?: Bindings;
}

export interface DrawableItemProps<Name extends string> extends ItemBaseProps<Name> {
  Left?: number;
  Top?: number;
  Width?: number;
  Height?: number;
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
  TextPadding?: TextPadding;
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

export interface GroupItemProps extends DrawableItemProps<'GroupItem'> {
  ChildsPositioning?: number;
  ChildsPositioningAlignment?: number;
  ChildAlignmentHorizontal?: number;
  ChildAlignmentVertical?: number;
  Childrens?: Item[];
}

export interface GradientItemProps extends DrawableItemProps<'GradientItem'> {
  /** A serialised WPF brush; see docs/format/simhub-item-model.md. */
  Color?: JsonObject;
}

export interface LinearGaugeItemProps extends DrawableItemProps<'LinearGaugeItem'> {
  Value?: number;
  Minimum?: number;
  Maximum?: number;
  GaugeColor?: string;
  AlternateGaugeColor?: string;
  UseAlternateStyle?: boolean;
  GaugeOrientation?: number;
  GaugeAlignment?: number;
  Steps?: number;
}

export interface WidgetItemProps extends DrawableItemProps<'WidgetItem'> {
  FileName?: string;
  InitialScreenIndex?: number;
  AutoSize?: boolean;
  FreezePageChanges?: boolean;
  Variables?: DashboardVariables;
}

export type TextItem = { kind: 'TextItem'; props: TextItemProps };
export type RectangleItem = { kind: 'RectangleItem'; props: RectangleItemProps };
export type EllipseItem = { kind: 'EllipseItem'; props: EllipseItemProps };
export type ImageItem = { kind: 'ImageItem'; props: ImageItemProps };
export type Layer = { kind: 'Layer'; props: LayerProps };
export type GroupItem = { kind: 'GroupItem'; props: GroupItemProps };
export type GradientItem = { kind: 'GradientItem'; props: GradientItemProps };
export type LinearGaugeItem = { kind: 'LinearGaugeItem'; props: LinearGaugeItemProps };
export type WidgetItem = { kind: 'WidgetItem'; props: WidgetItemProps };
/** An item of a type we don't model, or one whose typed keys don't hold their declared types. */
export type OpaqueItem = { kind: 'Opaque'; props: JsonObject };

export type Item =
  | TextItem
  | RectangleItem
  | EllipseItem
  | ImageItem
  | Layer
  | GroupItem
  | GradientItem
  | LinearGaugeItem
  | WidgetItem
  | OpaqueItem;

export interface DashboardVariable extends UntypedKeys {
  VariableName?: string;
  ValueExpression?: Formula;
  EvaluateOnlyOnce?: boolean;
  EvaluateBeforeScreenRoles?: boolean;
  OverrideWithParentDashboardVariableWhenAvailable?: boolean;
}

export interface DashboardVariables extends UntypedKeys {
  DashboardVariables?: DashboardVariable[];
}

export interface Screen extends UntypedKeys {
  Name?: string;
  ScreenId?: string;
  InGameScreen?: boolean;
  IdleScreen?: boolean;
  PitScreen?: boolean;
  ScreenEnabledExpression?: Formula;
  BackgroundColor?: string;
  Items?: Item[];
}

export interface ImageDescriptor extends UntypedKeys {
  Name?: string;
  Extension?: string;
  Width?: number;
  Height?: number;
  Length?: number;
  MD5?: string;
}

export interface DashboardMetadata extends UntypedKeys {
  Title?: string | null;
  Author?: string | null;
  Description?: string | null;
  Category?: string | null;
  SimHubVersion?: string;
  Width?: number;
  Height?: number;
}

/** The root object of a `.djson` file. */
export interface Dashboard extends UntypedKeys {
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
  /** Relative to the dashboard folder (or, for images, the entry name in the `.ressources` zip), `/`-separated. */
  path: string;
  bytes: Uint8Array;
}

export interface DashboardFile {
  /** e.g. `Setting.djson`; sidecars are named after it. */
  fileName: string;
  dashboard: Dashboard;
  /** The `<fileName>.metadata` sidecar. */
  metadata: DashboardMetadata | null;
  /** Entries of the `<fileName>.ressources` sidecar; empty when there is none. */
  images: PackageFile[];
}

export interface DashboardPackage {
  folderName: string;
  /** `<folderName>.djson`. */
  main: DashboardFile;
  widgets: DashboardFile[];
  /** `_SHFonts/*`. */
  fonts: PackageFile[];
  /** Every other file, kept byte for byte: thumbnails, previews, `.carclasses`, … */
  otherFiles: PackageFile[];
}
