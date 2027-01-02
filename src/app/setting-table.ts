// Every setting the property panel offers. A new setting is a new row here: the panel has no code
// per item type.
import type { ButtonAction } from '../model/button-item';
import type { Item } from '../model/dashboard';
import { MAX_LAYER_REPETITIONS } from '../model/defaults';
import type { SettingKey, SettingValue } from '../model/item-settings';

/** In the order the panel shows them; `own` holds the settings of the item's own type. */
export const SECTIONS = [
  { id: 'name', title: null, folded: false },
  { id: 'position', title: 'Position and size', folded: false },
  { id: 'appearance', title: 'Appearance', folded: false },
  { id: 'border', title: 'Border', folded: true },
  { id: 'effects', title: 'Effects', folded: true },
  { id: 'blinking', title: 'Blinking', folded: true },
  { id: 'refresh', title: 'Update rate', folded: true },
  { id: 'typography', title: 'Typography', folded: false },
  { id: 'own', title: null, folded: false },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];

export type NumberControl = {
  readonly control: 'number';
  readonly min: number;
  readonly max: number;
  readonly integer: boolean;
  /** One step of the field, and of one pixel of dragging its label; 1 without. */
  readonly step?: number;
  /** An opacity, with a slider beside its number: `min` and `max` are its ends. */
  readonly slider?: true;
};

export interface Option {
  readonly value: SettingValue;
  readonly label: string;
  /** Listed, but cannot be chosen. */
  readonly disabled?: boolean;
}

export type Control =
  | NumberControl
  | { readonly control: 'switch' }
  | { readonly control: 'choice'; readonly options: readonly Option[] }
  /** A font weight, the weights of the item's `Font` marked. */
  | { readonly control: 'weight'; readonly options: readonly Option[] }
  /** A font name: one of the dashboard's fonts, or any other typed in. */
  | { readonly control: 'font' }
  /** A widget file of the dashboard. */
  | { readonly control: 'widgetFile' }
  /** The index of a screen of the item's widget file, offered by the screen's name. */
  | { readonly control: 'screen' }
  /** `blank` is what SimHub writes for none, shown as an empty field. */
  | { readonly control: 'text'; readonly blank?: string }
  /** A button's action, with the key of a key press. */
  | { readonly control: 'action' }
  /** Text of several lines. */
  | { readonly control: 'lines' }
  | { readonly control: 'colour' }
  /** One of the dashboard's images. */
  | { readonly control: 'image' }
  /** A gradient brush: its direction and colour stops. */
  | { readonly control: 'gradient' };

export type Setting = Control & {
  readonly key: SettingKey;
  /** The plain name; within a set, the part's name. */
  readonly label: string;
  /** Settings of one set are changed together or one by one; null for a setting on its own. */
  readonly set: string | null;
  readonly section: SectionId;
  /** The items that have the setting and that SimHub does not ignore it on. */
  readonly kinds: readonly Item['kind'][];
  /** A change also writes the box of an automatically sized image. */
  readonly sizesImage?: true;
  /** The setting is shown only while the button's action is this one, or also has it. */
  readonly shownWithAction?: ButtonAction;
  /** The setting is shown only while the item's `key` holds one of `values`. */
  readonly shownWith?: { readonly key: SettingKey; readonly values: readonly SettingValue[] };
};

const DRAWABLE = [
  'TextItem',
  'RectangleItem',
  'EllipseItem',
  'ImageItem',
  'GroupItem',
  'ButtonItem',
  'GradientItem',
  'LinearGaugeItem',
  'ArcGaugeItem',
  'WidgetItem',
] as const;
const MODELLED = [...DRAWABLE, 'Layer'] as const;
const ALL = [...MODELLED, 'Opaque'] as const;

const number = (min = -Infinity, max = Infinity) =>
  ({ control: 'number', min, max, integer: false }) as const;
const whole = (min: number) => ({ control: 'number', min, max: Infinity, integer: true }) as const;
const opacity = { ...number(0, 100), slider: true } as const;
const wholeOpacity = { ...whole(0), max: 100, slider: true } as const;

const position = { set: null, section: 'position', kinds: DRAWABLE } as const;
// Also of an item of an unknown type.
const box = { ...position, kinds: [...DRAWABLE, 'Opaque'] } as const;
const borderWidth = { set: 'Border width', section: 'border', kinds: DRAWABLE } as const;
const radius = { set: 'Corner radius', section: 'border', kinds: DRAWABLE } as const;
const effect = { set: null, section: 'effects', kinds: DRAWABLE } as const;
const blinking = { set: null, section: 'blinking', kinds: MODELLED } as const;
const refresh = { set: null, section: 'refresh', kinds: MODELLED } as const;
const text = { set: null, section: 'own', kinds: ['TextItem'] } as const;
const typography = { ...text, section: 'typography' } as const;
const padding = { set: 'Padding', section: 'own', kinds: ['TextItem'] } as const;
const ellipse = { set: null, section: 'own', kinds: ['EllipseItem'] } as const;
const image = { set: null, section: 'own', kinds: ['ImageItem'] } as const;
const sizing = { ...image, sizesImage: true } as const;
const gradient = { set: null, section: 'own', kinds: ['GradientItem'] } as const;
const gauge = { set: null, section: 'own', kinds: ['LinearGaugeItem'] } as const;
const arc = { set: null, section: 'own', kinds: ['ArcGaugeItem'] } as const;
const monospaced = {
  ...text,
  shownWith: { key: 'UseMonospacedText', values: [true] },
} as const;

const layer = { set: null, section: 'own', kinds: ['Layer'] } as const;
const button = { set: null, section: 'own', kinds: ['ButtonItem'] } as const;
const buttonSizing = { ...button, sizesImage: true } as const;
const action = { ...button, control: 'text' } as const;
const group = { set: null, section: 'own', kinds: ['GroupItem', 'ButtonItem'] } as const;
const column = { ...group, shownWith: { key: 'ChildsPositioning', values: [1] } } as const;
const row = { ...group, shownWith: { key: 'ChildsPositioning', values: [2] } } as const;
const groupPadding = { ...group, set: 'Inner padding' } as const;
const childMargin = { ...group, set: 'Item margin' } as const;
const widget = { set: null, section: 'own', kinds: ['WidgetItem'] } as const;

/** The names `FontWeight` takes (docs/format/package.md, "Fonts"), without their synonyms. */
const WEIGHTS = [
  'Thin',
  'ExtraLight',
  'Light',
  'Normal',
  'Medium',
  'SemiBold',
  'Bold',
  'ExtraBold',
  'Black',
  'ExtraBlack',
].map((name) => ({ value: name, label: name }));

/** The options of an enum SimHub writes as a number, in the order of the numbers. */
const numbered = (...labels: string[]) => labels.map((label, value) => ({ value, label }));

export const SETTINGS: readonly Setting[] = [
  { key: 'Name', label: 'Name', set: null, section: 'name', kinds: ALL, control: 'text' },
  { key: 'Left', label: 'Left', ...box, ...number() },
  { key: 'Top', label: 'Top', ...box, ...number() },
  { key: 'Width', label: 'Width', ...box, ...number(0) },
  { key: 'Height', label: 'Height', ...box, ...number(0) },
  { key: 'Rotation', label: 'Rotation', ...position, ...number() },
  {
    key: 'Visible',
    label: 'Visible',
    set: null,
    section: 'appearance',
    kinds: ALL,
    control: 'switch',
  },
  {
    key: 'Opacity',
    label: 'Opacity',
    set: null,
    section: 'appearance',
    kinds: MODELLED,
    ...opacity,
  },
  {
    key: 'BackgroundColor',
    label: 'Background',
    set: null,
    section: 'appearance',
    kinds: DRAWABLE,
    control: 'colour',
  },
  {
    key: 'BorderStyle.BorderColor',
    label: 'Border colour',
    set: null,
    section: 'border',
    kinds: DRAWABLE,
    control: 'colour',
  },
  { key: 'BorderStyle.BorderTop', label: 'Top', ...borderWidth, ...whole(0) },
  { key: 'BorderStyle.BorderRight', label: 'Right', ...borderWidth, ...whole(0) },
  { key: 'BorderStyle.BorderBottom', label: 'Bottom', ...borderWidth, ...whole(0) },
  { key: 'BorderStyle.BorderLeft', label: 'Left', ...borderWidth, ...whole(0) },
  { key: 'BorderStyle.RadiusTopLeft', label: 'Top left', ...radius, ...whole(0) },
  { key: 'BorderStyle.RadiusTopRight', label: 'Top right', ...radius, ...whole(0) },
  { key: 'BorderStyle.RadiusBottomRight', label: 'Bottom right', ...radius, ...whole(0) },
  { key: 'BorderStyle.RadiusBottomLeft', label: 'Bottom left', ...radius, ...whole(0) },
  {
    key: 'BlurRadius',
    label: 'Blur',
    ...effect,
    kinds: DRAWABLE.filter((kind) => kind !== 'GroupItem'),
    ...number(0),
  },
  // At 90° nothing is left of the item.
  { key: 'SkewAngleX', label: 'Skew sideways (°)', ...effect, ...number(-89, 89) },
  { key: 'SkewAngleY', label: 'Skew up/down (°)', ...effect, ...number(-89, 89) },
  { key: 'BlinkEnabled', label: 'Blink', ...blinking, control: 'switch' },
  // A delay below 1 ms does not blink.
  { key: 'BlinkDelay', label: 'On/off time (ms)', ...blinking, ...whole(1) },
  {
    key: 'BlinkPhasisInverted',
    label: 'Starts',
    ...blinking,
    control: 'choice',
    options: [
      { value: false, label: 'Shown' },
      { value: true, label: 'Hidden' },
    ],
  },
  { key: 'RenderingSkip', label: 'Skipped frames', ...refresh, ...whole(0) },
  { key: 'MinimumRefreshIntervalMS', label: 'Minimum time (ms)', ...refresh, ...number(0) },
  { key: 'Text', label: 'Text', ...text, control: 'lines' },
  { key: 'TextColor', label: 'Text colour', ...text, control: 'colour' },
  { key: 'Font', label: 'Font', ...typography, control: 'font' },
  // SimHub draws no text at a size of 0 or less.
  { key: 'FontSize', label: 'Size', ...typography, ...number(1) },
  { key: 'FontWeight', label: 'Weight', ...typography, control: 'weight', options: WEIGHTS },
  {
    key: 'FontStyle',
    label: 'Style',
    ...typography,
    control: 'choice',
    options: ['Normal', 'Italic', 'Oblique'].map((name) => ({ value: name, label: name })),
  },
  {
    key: 'HorizontalAlignment',
    label: 'Horizontal align',
    ...typography,
    control: 'choice',
    options: numbered('Left', 'Centre', 'Right'),
  },
  {
    key: 'VerticalAlignment',
    label: 'Vertical align',
    ...typography,
    control: 'choice',
    options: numbered('Top', 'Middle', 'Bottom'),
  },
  {
    key: 'TextWrapping',
    label: 'Wrapping',
    ...text,
    control: 'choice',
    options: [
      { value: 1, label: 'Off' },
      { value: 2, label: 'Wrap' },
      { value: 0, label: 'Wrap, keep long words whole' },
    ],
  },
  { key: 'TextPadding.PaddingTop', label: 'Top', ...padding, ...whole(0) },
  { key: 'TextPadding.PaddingRight', label: 'Right', ...padding, ...whole(0) },
  { key: 'TextPadding.PaddingBottom', label: 'Bottom', ...padding, ...whole(0) },
  { key: 'TextPadding.PaddingLeft', label: 'Left', ...padding, ...whole(0) },
  { key: 'ShadowDepth', label: 'Shadow distance', ...text, ...whole(0) },
  { key: 'ShadowBlur', label: 'Shadow blur', ...text, ...whole(0) },
  { key: 'ShadowColor', label: 'Shadow colour', ...text, control: 'colour' },
  { key: 'ShadowDirection', label: 'Shadow direction (°)', ...text, ...number() },
  { key: 'UseMonospacedText', label: 'Equal-width characters', ...text, control: 'switch' },
  { key: 'CharWidth', label: 'Character width', ...monospaced, ...number(0) },
  { key: 'SpecialCharsWidth', label: 'Special width', ...monospaced, ...number(0) },
  { key: 'SpecialChars', label: 'Special characters', ...monospaced, control: 'text' },
  { key: 'FillColor', label: 'Fill', ...ellipse, control: 'colour' },
  { key: 'EllipseColor', label: 'Outline', ...ellipse, control: 'colour' },
  { key: 'EllipseThickness', label: 'Outline thickness', ...ellipse, ...number(0) },
  { key: 'EllipseBackgroundImage', label: 'Background image', ...ellipse, control: 'image' },
  { key: 'Image', label: 'Image', ...sizing, control: 'image' },
  { key: 'AutoSize', label: 'Automatic size', ...sizing, control: 'switch' },
  {
    key: 'AutoSizeScale',
    label: 'Scale',
    ...sizing,
    shownWith: { key: 'AutoSize', values: [true] },
    ...number(0),
    step: 0.01,
  },
  { key: 'Color', label: 'Brush', ...gradient, control: 'gradient' },
  { key: 'Value', label: 'Value', ...gauge, ...number() },
  { key: 'Minimum', label: 'Minimum', ...gauge, ...number() },
  { key: 'Maximum', label: 'Maximum', ...gauge, ...number() },
  { key: 'GaugeColor', label: 'Fill colour', ...gauge, control: 'colour' },
  { key: 'AlternateGaugeColor', label: 'Alternate colour', ...gauge, control: 'colour' },
  { key: 'UseAlternateStyle', label: 'Alternate style', ...gauge, control: 'switch' },
  {
    key: 'GaugeOrientation',
    label: 'Orientation',
    ...gauge,
    control: 'choice',
    options: numbered('Horizontal', 'Vertical'),
  },
  {
    key: 'GaugeAlignment',
    label: 'Fills from',
    ...gauge,
    control: 'choice',
    options: numbered('Left or bottom', 'Centre', 'Right or top'),
  },
  { key: 'Steps', label: 'Steps', ...gauge, ...whole(0) },
  { key: 'GaugeImage', label: 'Fill image', ...gauge, control: 'image' },
  { key: 'BackgroundImage', label: 'Background image', ...gauge, control: 'image' },
  { key: 'Value', label: 'Value', ...arc, ...number() },
  { key: 'SweepMinValue', label: 'Minimum', ...arc, ...number() },
  { key: 'SweepMaxValue', label: 'Maximum', ...arc, ...number() },
  { key: 'SweepColor', label: 'Arc colour', ...arc, control: 'colour' },
  { key: 'SweepBackgroundColor', label: 'Unfilled colour', ...arc, control: 'colour' },
  { key: 'ArcThickness', label: 'Thickness', ...arc, ...number(0) },
  { key: 'SweepStartAngle', label: 'Start angle (°)', ...arc, ...number() },
  { key: 'SweepAngle', label: 'Arc length (°)', ...arc, ...number(-360, 360) },
  {
    key: 'SweepAngleCounterClockWise',
    label: 'Direction',
    ...arc,
    control: 'choice',
    options: [
      { value: false, label: 'Clockwise' },
      { value: true, label: 'Counter-clockwise' },
    ],
  },
  { key: 'SweepRangeSteps', label: 'Steps', ...arc, ...number(0) },
  { key: 'UseEllipse', label: 'Stretch to an ellipse', ...arc, control: 'switch' },
  { key: 'CompleteCircleEnabled', label: 'Full circle behind', ...arc, control: 'switch' },
  { key: 'CompleteCircleColor', label: 'Full circle colour', ...arc, control: 'colour' },
  { key: 'IsEnabled', label: 'Enabled', ...button, control: 'switch' },
  { key: 'SimulatedKeyV2', label: 'Action', ...button, control: 'action' },
  {
    key: 'TriggerAction',
    label: 'Action name',
    ...action,
    shownWithAction: 'simhub',
    blank: 'None',
  },
  {
    key: 'TriggerSimHubInputName',
    label: 'Input name',
    ...action,
    shownWithAction: 'input',
    blank: '',
  },
  {
    key: 'TriggerControlMapperRoleName',
    label: 'Role name',
    ...action,
    shownWithAction: 'role',
    blank: '',
  },
  {
    key: 'ButtonStyle',
    label: 'Press mode',
    ...button,
    control: 'choice',
    options: numbered('Momentary', 'Toggle'),
  },
  { key: 'PressedOpacity', label: 'Pressed opacity', ...button, ...wholeOpacity },
  { key: 'DisabledOpacity', label: 'Disabled opacity', ...button, ...wholeOpacity },
  { key: 'Image', label: 'Image', ...buttonSizing, control: 'image' },
  { key: 'PressedImage', label: 'Pressed image', ...button, control: 'image' },
  { key: 'AutoSize', label: 'Automatic size', ...buttonSizing, control: 'switch' },
  {
    key: 'AutoSizeScale',
    label: 'Scale',
    ...buttonSizing,
    shownWith: { key: 'AutoSize', values: [true] },
    ...number(0),
    step: 0.01,
  },
  {
    key: 'Repetitions',
    label: 'Extra copies',
    ...layer,
    control: 'number',
    min: 0,
    max: MAX_LAYER_REPETITIONS,
    integer: true,
  },
  { key: 'RepeatTopOffset', label: 'Vertical distance', ...layer, ...number() },
  { key: 'RepeatLeftOffset', label: 'Horizontal distance', ...layer, ...number() },
  {
    key: 'ChildsPositioning',
    label: 'Placement',
    ...group,
    control: 'choice',
    options: numbered('Free', 'In a column', 'In a row', 'Each fills the group'),
  },
  {
    key: 'ChildsPositioningAlignment',
    label: 'Start from',
    ...column,
    control: 'choice',
    options: numbered('Top', 'Middle', 'Bottom'),
  },
  {
    key: 'ChildsPositioningAlignment',
    label: 'Start from',
    ...row,
    control: 'choice',
    options: numbered('Left', 'Centre', 'Right'),
  },
  {
    key: 'ChildAlignmentHorizontal',
    label: 'Item align',
    ...column,
    control: 'choice',
    options: numbered('Own position', 'Left', 'Centre', 'Right', 'Stretch'),
  },
  {
    key: 'ChildAlignmentVertical',
    label: 'Item align',
    ...row,
    control: 'choice',
    options: numbered('Own position', 'Top', 'Middle', 'Bottom', 'Stretch'),
  },
  { key: 'GroupPadding.PaddingTop', label: 'Top', ...groupPadding, ...whole(0) },
  { key: 'GroupPadding.PaddingRight', label: 'Right', ...groupPadding, ...whole(0) },
  { key: 'GroupPadding.PaddingBottom', label: 'Bottom', ...groupPadding, ...whole(0) },
  { key: 'GroupPadding.PaddingLeft', label: 'Left', ...groupPadding, ...whole(0) },
  { key: 'ChildsMargin.MarginTop', label: 'Top', ...childMargin, ...whole(0) },
  { key: 'ChildsMargin.MarginRight', label: 'Right', ...childMargin, ...whole(0) },
  { key: 'ChildsMargin.MarginBottom', label: 'Bottom', ...childMargin, ...whole(0) },
  { key: 'ChildsMargin.MarginLeft', label: 'Left', ...childMargin, ...whole(0) },
  { key: 'FileName', label: 'Widget file', ...widget, control: 'widgetFile' },
  { key: 'InitialScreenIndex', label: 'First screen', ...widget, control: 'screen' },
  { key: 'AutoSize', label: 'Automatic size', ...widget, control: 'switch' },
  { key: 'FreezePageChanges', label: 'Keep page fixed', ...widget, control: 'switch' },
  {
    key: 'EnableScreenRolesAndActivation',
    label: 'Screen roles and formulas',
    ...widget,
    control: 'switch',
  },
];

export function settingType(setting: Control, details: boolean): string {
  if (setting.control === 'number') {
    const { min, max, integer } = setting;
    const type = integer ? 'integer' : 'number';
    if (!details || (!Number.isFinite(min) && !Number.isFinite(max))) return type;
    return `${type} ${Number.isFinite(min) ? String(min) : ''}..${Number.isFinite(max) ? String(max) : ''}`;
  }
  if (details && 'options' in setting) {
    return setting.options
      .filter((option) => !option.disabled)
      .map(({ value, label }) => (value === label ? label : `${JSON.stringify(value)}=${label}`))
      .join(' | ');
  }
  return setting.control;
}
