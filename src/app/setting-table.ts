// Every setting the property panel offers. A new setting is a new row here: the panel has no code
// per item type.
import type { Item } from '../model/dashboard';
import type { SettingKey, SettingValue } from '../model/item-settings';

/** In the order the panel shows them; `own` holds the settings of the item's own type. */
export const SECTIONS = [
  { id: 'name', title: null, folded: false },
  { id: 'position', title: 'Position and size', folded: false },
  { id: 'appearance', title: 'Appearance', folded: false },
  { id: 'border', title: 'Border', folded: true },
  { id: 'blinking', title: 'Blinking', folded: true },
  { id: 'refresh', title: 'Update rate', folded: true },
  { id: 'own', title: null, folded: false },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];

export type NumberControl = {
  readonly control: 'number';
  readonly min: number;
  readonly max: number;
  readonly integer: boolean;
};

export type Control =
  | NumberControl
  | { readonly control: 'switch' }
  | {
      readonly control: 'choice';
      readonly options: readonly { readonly value: SettingValue; readonly label: string }[];
    }
  | { readonly control: 'text' }
  | { readonly control: 'colour' };

export type Setting = Control & {
  readonly key: SettingKey;
  /** The plain name; within a set, the part's name. */
  readonly label: string;
  /** Settings of one set are changed together or one by one; null for a setting on its own. */
  readonly set: string | null;
  readonly section: SectionId;
  /** The items that have the setting and that SimHub does not ignore it on. */
  readonly kinds: readonly Item['kind'][];
};

const DRAWABLE = [
  'TextItem',
  'RectangleItem',
  'EllipseItem',
  'ImageItem',
  'GroupItem',
  'GradientItem',
  'LinearGaugeItem',
  'WidgetItem',
] as const;
const MODELLED = [...DRAWABLE, 'Layer'] as const;
const ALL = [...MODELLED, 'Opaque'] as const;

const number = (min = -Infinity, max = Infinity) =>
  ({ control: 'number', min, max, integer: false }) as const;
const whole = (min: number) => ({ control: 'number', min, max: Infinity, integer: true }) as const;

const position = { set: null, section: 'position', kinds: DRAWABLE } as const;
const borderWidth = { set: 'Border width', section: 'border', kinds: DRAWABLE } as const;
const radius = { set: 'Corner radius', section: 'border', kinds: DRAWABLE } as const;
const blinking = { set: null, section: 'blinking', kinds: MODELLED } as const;
const refresh = { set: null, section: 'refresh', kinds: MODELLED } as const;

export const SETTINGS: readonly Setting[] = [
  { key: 'Name', label: 'Name', set: null, section: 'name', kinds: ALL, control: 'text' },
  { key: 'Left', label: 'Left', ...position, ...number() },
  { key: 'Top', label: 'Top', ...position, ...number() },
  { key: 'Width', label: 'Width', ...position, ...number(0) },
  { key: 'Height', label: 'Height', ...position, ...number(0) },
  { key: 'Rotation', label: 'Rotation', ...position, ...number() },
  {
    key: 'Visible',
    label: 'Visible',
    set: null,
    section: 'appearance',
    kinds: MODELLED,
    control: 'switch',
  },
  {
    key: 'Opacity',
    label: 'Opacity',
    set: null,
    section: 'appearance',
    kinds: MODELLED,
    ...number(0, 100),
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
];
