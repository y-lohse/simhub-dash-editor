// The items the editor adds, with the settings they start with. Where each value comes from:
// docs/format/simhub-item-model.md, "New items".
import { strToU8 } from 'fflate';
import { newGuid, namesOn } from './copy-items';
import { childItems, childPath, itemAtPath, SCREEN } from './containers';
import type { DashboardPackage, Item, JsonObject, JsonValue } from './dashboard';
import { insertItems } from './edit-structure';
import type { Box, Size } from './geometry';
import { parseDjson } from './parse-djson';

/** `corpus`, `public` and `docs` are recorded in docs/format/; `ours` is the editor's choice. */
export type StartSource = 'corpus' | 'public' | 'docs' | 'ours';

interface NewItemStart {
  /** The start of the item's `Name`. */
  readonly label: string;
  /** The size of an item placed by a click; our choice. */
  readonly size: Size;
  /** In the order written, between `$type` and the box. */
  readonly settings: Readonly<Record<string, readonly [JsonValue, StartSource]>>;
}

const CLEAR = '#00FFFFFF';
const GREY = '#FF808080';
const WHITE = '#FFFFFFFF';
const AMBER = '#FFFFCB31';

export const NEW_ITEMS = {
  TextItem: {
    label: 'Text',
    size: { width: 200, height: 70 },
    settings: {
      IsTextItem: [true, 'corpus'],
      Font: ['Segoe UI', 'public'],
      FontSize: [50, 'docs'],
      Text: ['Text', 'ours'],
      TextColor: [GREY, 'ours'],
      HorizontalAlignment: [0, 'docs'],
      VerticalAlignment: [0, 'docs'],
      BackgroundColor: [CLEAR, 'corpus'],
    },
  },
  RectangleItem: {
    label: 'Rectangle',
    size: { width: 200, height: 100 },
    settings: {
      IsRectangleItem: [true, 'corpus'],
      BackgroundColor: [GREY, 'ours'],
    },
  },
  EllipseItem: {
    label: 'Ellipse',
    size: { width: 100, height: 100 },
    settings: {
      FillColor: [GREY, 'ours'],
      EllipseColor: [WHITE, 'ours'],
      EllipseThickness: [0, 'ours'],
      BackgroundColor: [CLEAR, 'corpus'],
    },
  },
  ImageItem: {
    label: 'Image',
    size: { width: 100, height: 100 },
    settings: {
      AutoSize: [false, 'corpus'],
      BackgroundColor: [CLEAR, 'corpus'],
    },
  },
  GradientItem: {
    label: 'Gradient',
    size: { width: 200, height: 100 },
    settings: {
      Color: [
        {
          LinearGradientBrush: {
            '@StartPoint': '0,0',
            '@EndPoint': '1,0',
            '@MappingMode': 'RelativeToBoundingBox',
            '@SpreadMethod': 'Pad',
            '@xmlns': 'http://schemas.microsoft.com/winfx/2006/xaml/presentation',
            'LinearGradientBrush.GradientStops': {
              GradientStop: [
                { '@Color': '#FF2060E0', '@Offset': '0' },
                { '@Color': '#FFD43131', '@Offset': '1' },
              ],
            },
          },
        },
        'ours',
      ],
      BackgroundColor: [CLEAR, 'corpus'],
    },
  },
  LinearGaugeItem: {
    label: 'Linear gauge',
    size: { width: 300, height: 40 },
    settings: {
      IsLinearGauge: [true, 'corpus'],
      GaugeOrientation: [0, 'corpus'],
      GaugeAlignment: [0, 'corpus'],
      AutoSize: [false, 'corpus'],
      GaugeColor: [AMBER, 'ours'],
      AlternateGaugeColor: ['#FF008000', 'ours'],
      UseAlternateStyle: [false, 'corpus'],
      Minimum: [0, 'ours'],
      Maximum: [100, 'ours'],
      Value: [50, 'ours'],
      Steps: [0, 'corpus'],
      BackgroundColor: [GREY, 'ours'],
    },
  },
  ArcGaugeItem: {
    label: 'Arc gauge',
    size: { width: 150, height: 150 },
    settings: {
      ArcThickness: [20, 'ours'],
      UseEllipse: [false, 'public'],
      SweepMinValue: [0, 'ours'],
      SweepMaxValue: [100, 'ours'],
      Value: [50, 'ours'],
      SweepStartAngle: [-135, 'public'],
      SweepAngle: [270, 'public'],
      SweepAngleCounterClockWise: [false, 'public'],
      SweepRangeSteps: [0, 'docs'],
      SweepBackgroundColor: [GREY, 'ours'],
      SweepColor: [AMBER, 'ours'],
      CompleteCircleEnabled: [false, 'public'],
      CompleteCircleColor: [GREY, 'ours'],
      BackgroundColor: [CLEAR, 'corpus'],
    },
  },
  ButtonItem: {
    label: 'Button',
    size: { width: 200, height: 80 },
    settings: {
      AutoSize: [false, 'public'],
      Image: ['None', 'public'],
      PressedImage: ['None', 'public'],
      SimulatedKey: [0, 'public'],
      SimulatedKeyV2: [{ Win: false, Ctrl: false, Alt: false, Shift: false }, 'public'],
      SimulateKey: [false, 'public'],
      TriggerAction: ['None', 'public'],
      TriggerSimHubInputName: ['', 'public'],
      TriggerControlMapperRoleName: ['', 'public'],
      ButtonStyle: [0, 'public'],
      IsEnabled: [true, 'docs'],
      DisabledOpacity: [50, 'public'],
      PressedOpacity: [100, 'docs'],
      ChildsPositioning: [0, 'corpus'],
      ChildsPositioningAlignment: [0, 'corpus'],
      GroupPadding: [{}, 'corpus'],
      ChildsMargin: [{}, 'corpus'],
      ChildAlignmentHorizontal: [0, 'corpus'],
      ChildAlignmentVertical: [0, 'corpus'],
      Childrens: [[], 'corpus'],
      BackgroundColor: [GREY, 'ours'],
    },
  },
  WidgetItem: {
    label: 'Widget',
    size: { width: 200, height: 100 },
    settings: {
      Variables: [{ DashboardVariables: [] }, 'corpus'],
      NextScreenCommand: [0, 'public'],
      PreviousScreenCommand: [0, 'public'],
      // A drawn widget is given `false`: see `newItem`.
      AutoSize: [true, 'public'],
      InitialScreenIndex: [0, 'corpus'],
      FreezePageChanges: [false, 'public'],
      EnableScreenRolesAndActivation: [false, 'public'],
      IgnoreSavedScreensEx: [true, 'public'],
      BackgroundColor: [CLEAR, 'corpus'],
    },
  },
} as const satisfies Record<string, NewItemStart>;

export type NewItemKind = keyof typeof NEW_ITEMS;

/**
 * A new item of `kind` in the box. With `drawn` the user chose the size, so a widget does not take
 * its file's. It has no id until it is inserted.
 */
export function newItem(
  kind: NewItemKind,
  name: string,
  box: Box,
  drawn: boolean,
  offeredFonts: readonly string[] = [],
): Item {
  const start: NewItemStart = NEW_ITEMS[kind];
  const json: JsonObject = {
    $type: `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${kind}, SimHub.Plugins`,
    ...Object.fromEntries(Object.entries(start.settings).map(([key, [value]]) => [key, value])),
    // docs/format/simhub-item-model.md, "Names and ids on items": SimHub needs it unique.
    ...(kind === 'WidgetItem' ? { WidgetUniqueInstanceId: newGuid() } : {}),
    Height: box.height,
    Left: box.left,
    Top: box.top,
    Visible: true,
    BlinkPhasisInverted: false,
    Width: box.width,
    Name: name,
    RenderingSkip: 0,
    MinimumRefreshIntervalMS: 0,
  };
  if (kind === 'TextItem' && offeredFonts[0] !== undefined) json['Font'] = offeredFonts[0];
  if (kind === 'WidgetItem' && drawn) json['AutoSize'] = false;
  // Read like an imported item, which types it without a cast and shares nothing with the table.
  const read = parseDjson(
    strToU8(JSON.stringify({ Screens: [{ Items: [json] }] })),
    'new item.djson',
  );
  const item = read.ok ? read.value.Screens?.[0]?.Items?.[0] : undefined;
  if (!read.ok || read.warnings.length > 0 || item === undefined) {
    throw new Error(`Invariant: a new ${kind} does not read back`);
  }
  return item;
}

interface OnScreen {
  readonly fileName: string;
  readonly screenIndex: number;
}

/** "Text 1": the type's label with the first number no item of the screen is named with. */
export function newItemName(
  dashboardPackage: DashboardPackage,
  screen: OnScreen,
  kind: NewItemKind,
): string {
  const taken = namesOn(dashboardPackage, screen);
  const { label } = NEW_ITEMS[kind];
  let number = 1;
  while (taken.has(`${label} ${String(number)}`)) number += 1;
  return `${label} ${String(number)}`;
}

export function placeNewItem(
  pkg: DashboardPackage,
  on: OnScreen & { container: string },
  kind: NewItemKind,
  box: Box,
  drawn: boolean,
  offeredFonts: readonly string[],
) {
  return addItem(pkg, on, newItem(kind, newItemName(pkg, on, kind), box, drawn, offeredFonts));
}

/** The package with `item` in front of everything in `container` of the screen, and its path. */
export function addItem(
  dashboardPackage: DashboardPackage,
  screen: OnScreen & { readonly container: string },
  item: Item,
): { dashboardPackage: DashboardPackage; path: string } {
  const { main, widgets } = dashboardPackage;
  const file = [main, ...widgets].find((candidate) => candidate.fileName === screen.fileName);
  const items = file?.dashboard.Screens?.[screen.screenIndex]?.Items ?? [];
  const holder = screen.container === SCREEN ? undefined : itemAtPath(items, screen.container);
  const index = holder === undefined ? items.length : childItems(holder).length;
  return {
    dashboardPackage: insertItems(dashboardPackage, { ...screen, index }, [item]),
    path: childPath(screen.container, index),
  };
}
