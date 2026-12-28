import { describe, expect, it } from 'vitest';
import { itemAtPath } from '../model/containers';
import type { DashboardFile, DashboardPackage, Item, WidgetItem } from '../model/dashboard';
import { updateItem } from '../model/edit-dashboard';
import { deleteScreen, moveScreen } from '../model/edit-screens';
import { insertItems, moveItems, removeItems } from '../model/edit-structure';
import { deleteWidget, renameWidget } from '../model/edit-widgets';
import { asNewFile } from '../model/file-identity';
import { asNewItem } from '../model/item-identity';
import { withSetting } from '../model/item-settings';
import { asNewScreen } from '../model/screen-identity';
import {
  backTo,
  followed,
  gameScreen,
  keptPick,
  livePick,
  openedKey,
  openItem,
  pickScreen,
  pinnedPick,
  stayOn,
  type ScreenPick,
} from './opened-widgets';
import { holdScreen, type ScreenRef } from './shown-screen';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

const widget = (FileName: string, props = {}): WidgetItem => ({
  kind: 'WidgetItem',
  props: { $type: `${MODELS}.WidgetItem, SimHub.Plugins`, FileName, ...props },
});
const layer = (...Childrens: Item[]): Item => ({
  kind: 'Layer',
  props: { $type: `${MODELS}.Layer, SimHub.Plugins`, Childrens },
});
const file = (fileName: string, ...screens: Item[][]): DashboardFile => ({
  fileName,
  dashboard: { Screens: screens.map((items) => asNewScreen({ Items: items.map(asNewItem) })) },
  metadata: null,
  images: null,
});

// Main: screen 0 empty, screen 1 with a dial in a layer and an outer; the outer's screen 1 holds a dial.
const open: DashboardPackage = {
  folderName: 'Main',
  main: file('Main.djson', [], [layer(widget('dial.djson')), widget('Outer.djson')]),
  widgets: [
    file('Dial.djson', [], []),
    file('Outer.djson', [], [widget('Dial.djson')]),
    file('Spare.djson', []),
  ],
  fonts: [],
  otherFiles: [],
};

const at = (fileName: string, screenIndex: number): ScreenRef => ({ fileName, screenIndex });
const RACE = at('Main.djson', 1);
const dashboard = (follows: boolean): ScreenPick => ({
  held: holdScreen(open, RACE),
  follows,
  above: [],
});

function itemAt({ main, widgets }: DashboardPackage, from: ScreenRef, path: string): WidgetItem {
  const found = [main, ...widgets].find(({ fileName }) => fileName === from.fileName);
  const item = itemAtPath(found?.dashboard.Screens?.[from.screenIndex]?.Items ?? [], path);
  if (item?.kind !== 'WidgetItem') throw new Error('No widget there');
  return item;
}
function opened(pick: ScreenPick, from: ScreenRef, path: string, screenIndex = 0): ScreenPick {
  const next = openItem(open, pick, from, itemAt(open, from, path), screenIndex);
  if (next === null) throw new Error('Not opened');
  return next;
}

/** The canvases as text, `*` for one that follows by itself: `Main.djson 1* [0.0] › Dial.djson 0`. */
const shown = ({ above, held, follows }: ScreenPick) =>
  [
    ...above.map(
      (canvas) =>
        `${canvas.held.fileName} ${String(canvas.held.screenIndex)}${canvas.follows ? '*' : ''} [${canvas.opened?.path ?? ''}]`,
    ),
    `${held.fileName} ${String(held.screenIndex)}${follows ? '*' : ''}`,
  ].join(' › ');

const inLayer = opened(dashboard(true), RACE, '0.0');
const outer = opened(dashboard(true), RACE, '1', 1);
const nested = opened(outer, at('Outer.djson', 1), '0');

describe('opening and leaving', () => {
  it('opens items on top of each other and holds the canvases above', () => {
    expect(shown(inLayer)).toBe('Main.djson 1* [0.0] › Dial.djson 0*');
    expect(shown(nested)).toBe('Main.djson 1* [1] › Outer.djson 1* [0] › Dial.djson 0*');
    const [, outerFile] = open.widgets;
    expect(livePick(open, nested, false)).toMatchObject({
      screen: RACE,
      opened: [
        { path: '1', file: outerFile, screenIndex: 1 },
        { path: '0', file: open.widgets[0], screenIndex: null },
      ],
    });
    expect(livePick(open, nested, true)?.opened.at(-1)?.screenIndex).toBe(0);
    expect(livePick(open, dashboard(true), false)).toBeNull();
    expect(livePick(open, dashboard(true), true)).toMatchObject({ screen: RACE, opened: [] });
  });

  it('goes back to any level, following the game again only when that shows the item', () => {
    const shows = { choice: 1, pages: [1, 0] };
    expect(shown(backTo(nested, 1, shows))).toBe('Main.djson 1* [1] › Outer.djson 1*');
    expect(shown(backTo(nested, 0, shows))).toBe('Main.djson 1*');
    expect(shown(backTo(nested, 1, { choice: 1, pages: [0, 0] }))).toBe(
      'Main.djson 1* [1] › Outer.djson 1',
    );
    expect(shown(backTo(nested, 0, { choice: 0, pages: [1, 0] }))).toBe('Main.djson 1');
  });

  it('shows a picked screen for the same copy, there or on a canvas above', () => {
    const from = at('Dial.djson', 0);
    expect(shown(pickScreen(open, nested, from, at('Dial.djson', 1)))).toBe(
      'Main.djson 1* [1] › Outer.djson 1* [0] › Dial.djson 1',
    );
    expect(shown(pickScreen(open, nested, from, at('Outer.djson', 0)))).toBe(
      'Main.djson 1* [1] › Outer.djson 0',
    );
    expect(shown(pickScreen(open, nested, from, at('Main.djson', 0)))).toBe('Main.djson 0');
    expect(shown(followed(pickScreen(open, nested, from, at('Dial.djson', 1))))).toBe(
      'Main.djson 1* [1] › Outer.djson 1* [0] › Dial.djson 1*',
    );
  });

  it('opens another file as its first item shows it, or by itself', () => {
    const first = at('Main.djson', 0);
    const main = { ...dashboard(true), held: holdScreen(open, first) };
    expect(shown(pickScreen(open, main, first, at('Dial.djson', 1)))).toBe(
      'Main.djson 1* [0.0] › Dial.djson 1',
    );
    const spare = pickScreen(open, main, first, at('Spare.djson', 0));
    expect(shown(spare)).toBe('Main.djson 0* [] › Spare.djson 0');
    expect(livePick(open, spare, false)).toMatchObject({
      screen: at('Spare.djson', 0),
      opened: [],
    });
    expect(shown(followed(spare))).toBe('Main.djson 0*');
    expect(shown(backTo(spare, 0, { choice: 1, pages: [] }))).toBe('Main.djson 0*');
  });
});

describe('the screen SimHub would show', () => {
  const pages = (key: string, ...list: number[]) => ({ key, pages: list });

  it('is the choice on the dashboard and the opened copy’s on a widget, by identity', () => {
    const main = gameScreen(open, dashboard(true), 1, null);
    expect(main?.canvas).toBe('');
    const { dashboardPackage } = moveScreen(open, 'Main.djson', 1, 0);
    expect(gameScreen(dashboardPackage, dashboard(true), 0, null)).toEqual(main);
    const copy = gameScreen(open, nested, 1, pages(openedKey(nested), 1, 0));
    expect(copy?.canvas).not.toBe('');
    expect(gameScreen(open, nested, 0, pages(openedKey(nested), 1, 0))).toEqual(copy);
    expect(gameScreen(open, nested, 1, pages(openedKey(nested), 1, 1))).not.toEqual(copy);
    // Not computed for this copy yet.
    expect(gameScreen(open, nested, 1, pages(openedKey(outer), 1))).toBeNull();
  });

  it('is the dashboard’s for a widget file opened by itself', () => {
    const first = at('Main.djson', 0);
    const main = { ...dashboard(true), held: holdScreen(open, first) };
    const spare = pickScreen(open, main, first, at('Spare.djson', 0));
    expect(gameScreen(open, spare, 1, null)).toEqual(gameScreen(open, main, 1, null));
  });

  it('pins a following canvas to the screen it showed, and leaves a held one', () => {
    const began = holdScreen(open, at('Main.djson', 0));
    expect(shown(pinnedPick(open, dashboard(true), began))).toBe('Main.djson 0*');
    expect(shown(pinnedPick(open, dashboard(false), began))).toBe('Main.djson 1');
  });

  it('holds a following canvas where it is, and leaves a held one', () => {
    const here = holdScreen(open, at('Main.djson', 0));
    expect(shown(stayOn(dashboard(true), here))).toBe('Main.djson 0');
    expect(shown(stayOn(dashboard(false), here))).toBe('Main.djson 1');
  });
});

describe('what stays open through edits', () => {
  const place = (
    screenIndex: number,
    container: string,
    index: number,
    fileName = 'Main.djson',
  ) => ({
    fileName,
    screenIndex,
    container,
    index,
  });

  it('is the same pick while nothing on the way changes', () => {
    const edited = updateItem(open, 'Main.djson', 1, '1', (item) => withSetting(item, 'Left', 10));
    expect(edited).not.toBe(open);
    expect(keptPick(edited, nested)).toBe(nested);
  });

  it('follows its item and its screens to where they are', () => {
    const inserted = insertItems(open, place(1, '', 0), [widget('Spare.djson')]);
    expect(shown(keptPick(inserted, inLayer))).toBe('Main.djson 1* [1.0] › Dial.djson 0*');
    const taken = moveItems(open, 'Main.djson', 1, ['0.0'], place(0, '', 0));
    expect(shown(keptPick(taken, inLayer))).toBe('Main.djson 0* [0] › Dial.djson 0*');
    const { dashboardPackage } = moveScreen(open, 'Main.djson', 1, 0);
    expect(shown(keptPick(dashboardPackage, inLayer))).toBe('Main.djson 0* [0.0] › Dial.djson 0*');
  });

  it('closes down to the canvas whose item is gone or shows another file', () => {
    const without = removeItems(open, 'Main.djson', 1, ['1']);
    expect(shown(keptPick(without, nested))).toBe('Main.djson 1*');
    const inner = removeItems(open, 'Outer.djson', 1, ['0']);
    expect(shown(keptPick(inner, nested))).toBe('Main.djson 1* [1] › Outer.djson 1*');
    const other = updateItem(open, 'Outer.djson', 1, '0', (item) =>
      withSetting(item, 'FileName', 'Spare.djson'),
    );
    expect(shown(keptPick(other, nested))).toBe('Main.djson 1* [1] › Outer.djson 1*');
    const { dashboardPackage } = deleteScreen(open, 'Outer.djson', 1);
    expect(shown(keptPick(dashboardPackage, nested))).toBe('Main.djson 1* [1] › Outer.djson 0*');
  });

  it('shows the nearest screen when the opened one is deleted', () => {
    const second = pickScreen(open, inLayer, at('Dial.djson', 0), at('Dial.djson', 1));
    const { dashboardPackage } = deleteScreen(open, 'Dial.djson', 1);
    expect(shown(keptPick(dashboardPackage, second))).toBe('Main.djson 1* [0.0] › Dial.djson 0');
  });

  it('follows a renamed file, the opened one or one above, and undo of that', () => {
    const files = { ...open, widgets: open.widgets.map(asNewFile), main: asNewFile(open.main) };
    const from = { ...dashboard(true), held: holdScreen(files, RACE) };
    const first = openItem(files, from, RACE, itemAt(files, RACE, '1'), 1);
    const inOuter = at('Outer.djson', 1);
    const inner = first && openItem(files, first, inOuter, itemAt(files, inOuter, '0'), 0);
    if (inner === null) throw new Error('Not opened');
    const outside = renameWidget(files, 'Outer.djson', 'Round').dashboardPackage;
    const both = renameWidget(outside, 'Dial.djson', 'Clock').dashboardPackage;
    const now = keptPick(both, inner);
    expect(shown(now)).toBe('Main.djson 1* [1] › Round.djson 1* [0] › Clock.djson 0*');
    expect(shown(keptPick(files, now))).toBe(shown(inner));
  });

  it('closes down to where the deleted file was opened', () => {
    const files = { ...open, widgets: open.widgets.map(asNewFile), main: asNewFile(open.main) };
    const from = { ...dashboard(true), held: holdScreen(files, RACE) };
    const first = openItem(files, from, RACE, itemAt(files, RACE, '1'), 1);
    if (first === null) throw new Error('Not opened');
    expect(shown(keptPick(deleteWidget(files, 'Outer.djson'), first))).toBe('Main.djson 1*');
  });

  it('stays on the file while a formula says which one the item shows', () => {
    const bound = updateItem(open, 'Main.djson', 1, '1', (item) =>
      item.kind === 'WidgetItem'
        ? {
            ...item,
            props: {
              ...item.props,
              FileName: 'Spare.djson',
              Bindings: {
                FileName: {
                  kind: 'Formula',
                  props: { Mode: 2, Formula: { Expression: "'Outer.djson'" } },
                },
              },
            },
          }
        : item,
    );
    expect(keptPick(bound, outer)).toBe(outer);
  });
});
