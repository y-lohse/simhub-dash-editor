import { readFileSync, writeFileSync } from 'node:fs';
import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DashboardPackage, Item } from './dashboard';
import { serializeDjson } from './export-djson';
import { addItem, NEW_ITEMS, newItem, newItemName, type NewItemKind } from './new-items';
import { newDashboard } from './new-dashboard';
import { parseDjson } from './parse-djson';

const KINDS = Object.keys(NEW_ITEMS).filter((kind): kind is NewItemKind => kind in NEW_ITEMS);
const box = { left: 10, top: 20, width: 30, height: 40 };
const screen = { fileName: 'Empty.djson', screenIndex: 0 };

function empty(): DashboardPackage {
  return newDashboard({
    name: 'Empty',
    width: 800,
    height: 480,
    dashboardId: '00000000-0000-4000-8000-000000000001',
    screenId: '00000000-0000-4000-8000-000000000002',
  });
}

function withItem(dashboardPackage: DashboardPackage, item: Item, container = '') {
  return addItem(dashboardPackage, { ...screen, container }, item);
}

const itemsOf = ({ main }: DashboardPackage) => main.dashboard.Screens?.[0]?.Items ?? [];

describe('newItem', () => {
  it.each(KINDS)('writes a %s that reads back without warnings, $type first', (kind) => {
    const added = withItem(empty(), newItem(kind, 'x 1', box, false));
    const text = serializeDjson(added.dashboardPackage.main.dashboard);

    const read = parseDjson(strToU8(text), 'Empty.djson');

    expect(read.ok && read.warnings).toEqual([]);
    const [item] = read.ok ? (read.value.Screens?.[0]?.Items ?? []) : [];
    expect(item?.kind).toBe(kind);
    expect(Object.keys(item?.props ?? {})[0]).toBe('$type');
    expect(text).toContain(
      `"Items":[{"$type":"SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${kind}, SimHub.Plugins"`,
    );
    expect(item?.props).toMatchObject({
      Left: 10,
      Top: 20,
      Width: 30,
      Height: 40,
      Name: 'x 1',
      Visible: true,
    });
  });

  it('starts a text at size 50, as Dash Studio does', () => {
    expect(newItem('TextItem', 'Text 1', box, false).props).toMatchObject({ FontSize: 50 });
  });

  it('gives a widget its file’s size when placed, and the drawn one when drawn', () => {
    expect(newItem('WidgetItem', 'w', box, false).props).toMatchObject({ AutoSize: true });
    expect(newItem('WidgetItem', 'w', box, true).props).toMatchObject({ AutoSize: false });
  });

  it('gives each widget its own instance id', () => {
    const id = () => {
      const item = newItem('WidgetItem', 'w', box, false);
      const value: unknown = Reflect.get(item.props, 'WidgetUniqueInstanceId');
      return value;
    };
    expect(id()).toMatch(/^[\da-f-]{36}$/);
    expect(id()).not.toBe(id());
  });

  it('shares no object with the table', () => {
    const item = newItem('RectangleItem', 'r', box, false);
    if (item.kind !== 'RectangleItem' || item.props.BorderStyle === undefined) throw new Error();
    item.props.BorderStyle.BorderTop = 9;
    expect(NEW_ITEMS.RectangleItem.settings.BorderStyle[0].BorderTop).toBe(2);
  });
});

describe('newItemName', () => {
  it('takes the first number free on the screen, in containers too', () => {
    let current = empty();
    expect(newItemName(current, screen, 'TextItem')).toBe('Text 1');
    current = withItem(current, newItem('ButtonItem', 'Button 1', box, false)).dashboardPackage;
    current = withItem(current, newItem('TextItem', 'Text 1', box, false), '0').dashboardPackage;
    current = withItem(current, newItem('TextItem', 'Text 3', box, false)).dashboardPackage;

    expect(newItemName(current, screen, 'TextItem')).toBe('Text 2');
    expect(newItemName(current, screen, 'ButtonItem')).toBe('Button 2');
    expect(newItemName(current, screen, 'LinearGaugeItem')).toBe('Linear gauge 1');
  });
});

describe('addItem', () => {
  it('puts the item in front of everything on the screen, or in the container', () => {
    const first = withItem(empty(), newItem('ButtonItem', 'b', box, false));
    const second = withItem(first.dashboardPackage, newItem('TextItem', 't', box, false));
    const inside = withItem(second.dashboardPackage, newItem('TextItem', 'u', box, false), '0');

    expect([first.path, second.path, inside.path]).toEqual(['0', '1', '0.0']);
    expect(itemsOf(inside.dashboardPackage).map((item) => item.props['Name'])).toEqual(['b', 't']);
    const [button] = itemsOf(inside.dashboardPackage);
    expect(button?.kind === 'ButtonItem' && button.props.Childrens).toHaveLength(1);
  });
});

// The screen "New items" of fixtures/to-confirm/, which the owner opens in SimHub, holds each type
// exactly as the editor adds it, placed by a click. UPDATE_FIXTURE=1 writes it again.
describe('the "New items" screen of fixtures/to-confirm', () => {
  const file = new URL('../../fixtures/to-confirm/to-confirm.djson', import.meta.url);
  const SCREEN_NAME = 'New items';
  const CELL = { width: 400, height: 210 };

  const cell = (index: number) => ({
    left: 40 + (index % 3) * CELL.width,
    top: 60 + Math.floor(index / 3) * CELL.height,
  });

  function expected(): Record<string, unknown>[] {
    return KINDS.map((kind, index) => {
      const item = newItem(
        kind,
        `${NEW_ITEMS[kind].label} 1`,
        { ...cell(index), top: cell(index).top + 30, ...NEW_ITEMS[kind].size },
        false,
      );
      return JSON.parse(JSON.stringify(item.props)) as Record<string, unknown>;
    });
  }

  const label = (name: string, left: number, top: number, size: number) => ({
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins',
    IsTextItem: true,
    Font: 'Turret Road',
    FontSize: size,
    Text: name,
    TextColor: '#FFC8C8C8',
    HorizontalAlignment: 0,
    VerticalAlignment: 0,
    BackgroundColor: '#00FFFFFF',
    Height: size + 10,
    Left: left,
    Top: top,
    Visible: true,
    BlinkPhasisInverted: false,
    Width: 360,
    Name: `label: ${name}`,
    RenderingSkip: 0,
    MinimumRefreshIntervalMS: 0,
  });

  interface Screen {
    Name: string;
    Items: Record<string, unknown>[];
  }
  const read = () => JSON.parse(readFileSync(file, 'utf8')) as { Screens: Screen[] };
  // The one value that is new every time.
  const comparable = ({ WidgetUniqueInstanceId, ...item }: Record<string, unknown>) => ({
    ...item,
    hasInstanceId: typeof WidgetUniqueInstanceId === 'string',
  });

  if (process.env['UPDATE_FIXTURE'] === '1') {
    const text = readFileSync(file, 'utf8');
    if (!read().Screens.some((screen) => screen.Name === SCREEN_NAME)) {
      const screen = {
        RenderingSkip: 0,
        Name: SCREEN_NAME,
        InGameScreen: false,
        IdleScreen: false,
        PitScreen: false,
        ScreenId: '3f0d2c1e-6a47-4d8b-9b6e-8a1f4c2d7e91',
        AllowOverlays: true,
        IsForegroundLayer: false,
        IsOverlayLayer: false,
        OverlayTriggerExpression: { Expression: '' },
        ScreenEnabledExpression: { Expression: '' },
        OverlayMaxDuration: 0,
        OverlayMinDuration: 0,
        IsBackgroundLayer: false,
        BackgroundColor: '#FF000000',
        MinimumRefreshIntervalMS: 0,
        Items: [
          label(SCREEN_NAME, 12, 6, 24),
          ...expected().flatMap((item, index) => [
            label(String(item['Name']), cell(index).left, cell(index).top, 14),
            item,
          ]),
        ],
      };
      // Appended as text, so that the rest of the hand-written file stays as it is.
      const added = JSON.stringify(screen, null, 2).replaceAll('\n', '\n    ');
      writeFileSync(file, text.replace(/\n {4}\}\n {2}\]/, `\n    },\n    ${added}\n  ]`));
    }
  }

  it('is what the editor adds', () => {
    const screen = read().Screens.find((candidate) => candidate.Name === SCREEN_NAME);
    const items = screen?.Items.filter((item) => !String(item['Name']).startsWith('label: '));

    expect(items?.map(comparable)).toEqual(expected().map(comparable));
  });
});
