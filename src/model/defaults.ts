// Every value here has a source in docs/format/simhub-item-model.md ("Defaults of omitted keys").
// Keys whose default is unknown are deliberately absent.
import type {
  ArcGaugeItemProps,
  BorderStyle,
  ButtonItemProps,
  DrawableItemProps,
  GroupItemProps,
  ImageItemProps,
  ItemBaseProps,
  LayerProps,
  MarginStyle,
  PaddingStyle,
  TextItemProps,
} from './dashboard';

export type Defaults<T> = { readonly [K in keyof T]?: Exclude<T[K], undefined> };

export const ITEM_DEFAULTS = {
  Opacity: 100,
  Rotation: 0,
  BlurRadius: 0,
  BlinkEnabled: false,
  BlinkDelay: 250,
  BlinkPhasisInverted: false,
} as const satisfies Defaults<ItemBaseProps<string>>;

export const DRAWABLE_ITEM_DEFAULTS = {
  ...ITEM_DEFAULTS,
  SkewAngleX: 0,
  SkewAngleY: 0,
  BackgroundColor: '#00FFFFFF',
} as const satisfies Defaults<DrawableItemProps<string>>;

export const TEXT_ITEM_DEFAULTS = {
  ...ITEM_DEFAULTS,
  Text: '',
  TextColor: '#FFFFFFFF',
  FontSize: 20,
  FontWeight: 'Normal',
  FontStyle: 'Normal',
  HorizontalAlignment: 0,
  VerticalAlignment: 0,
  TextWrapping: 1,
  ShadowDepth: 0,
  ShadowBlur: 0,
  ShadowColor: '#FF808080',
  ShadowDirection: 315,
  CharWidth: 40,
  SpecialCharsWidth: 20,
  SpecialChars: '.,:;',
} as const satisfies Defaults<TextItemProps>;

export const IMAGE_ITEM_DEFAULTS = {
  ...ITEM_DEFAULTS,
  AutoSizeScale: 1,
} as const satisfies Defaults<ImageItemProps>;

export const ARC_GAUGE_ITEM_DEFAULTS = {
  ...DRAWABLE_ITEM_DEFAULTS,
  SweepRangeSteps: 0,
} as const satisfies Defaults<ArcGaugeItemProps>;

export const LAYER_DEFAULTS = {
  ...ITEM_DEFAULTS,
  Repetitions: 0,
  RepeatTopOffset: 30,
  RepeatLeftOffset: 0,
} as const satisfies Defaults<LayerProps>;

/** The editor's limit on a layer's extra copies (docs/format/simhub-item-model.md, "Layers"). */
export const MAX_LAYER_REPETITIONS = 256;

export const GROUP_ITEM_DEFAULTS = {
  ...DRAWABLE_ITEM_DEFAULTS,
  ChildsPositioning: 0,
  ChildsPositioningAlignment: 0,
  ChildAlignmentHorizontal: 0,
  ChildAlignmentVertical: 0,
} as const satisfies Defaults<GroupItemProps>;

export const BUTTON_ITEM_DEFAULTS = {
  ...GROUP_ITEM_DEFAULTS,
  IsEnabled: true,
  PressedOpacity: 100,
  DisabledOpacity: 50,
  AutoSize: false,
  AutoSizeScale: 1,
  ButtonStyle: 0,
} as const satisfies Defaults<ButtonItemProps>;

export const PADDING_STYLE_DEFAULTS = {
  PaddingTop: 0,
  PaddingBottom: 0,
  PaddingLeft: 0,
  PaddingRight: 0,
} as const satisfies Defaults<PaddingStyle>;

export const MARGIN_STYLE_DEFAULTS = {
  MarginTop: 0,
  MarginBottom: 0,
  MarginLeft: 0,
  MarginRight: 0,
} as const satisfies Defaults<MarginStyle>;

export const BORDER_STYLE_DEFAULTS = {
  BorderColor: '#FFFFFFFF',
  BorderTop: 0,
  BorderBottom: 0,
  BorderLeft: 0,
  BorderRight: 0,
  RadiusTopLeft: 0,
  RadiusTopRight: 0,
  RadiusBottomLeft: 0,
  RadiusBottomRight: 0,
} as const satisfies Defaults<BorderStyle>;

/**
 * The value SimHub uses for `key`: the one in the file, or SimHub's default when the file omits it.
 * Never writes the default into `props`, so export only writes what the file had.
 */
export function effective<P extends object, D extends Defaults<P>, K extends keyof D & keyof P>(
  props: P,
  defaults: D,
  key: K,
): NonNullable<P[K]> | D[K] {
  return props[key] ?? defaults[key];
}
