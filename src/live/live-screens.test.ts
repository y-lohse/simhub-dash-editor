// What the live state keeps with its screen when screens are added, removed and moved between two
// frames.
import { describe, expect, it } from 'vitest';
import type { Binding, DashboardPackage, Item, Screen } from '../model/dashboard';
import { addScreen, deleteScreen, duplicateScreen, moveScreen } from '../model/edit-screens';
import { asNewItem } from '../model/item-identity';
import { asNewScreen } from '../model/screen-identity';
import { computeDashboardFrame, type DashboardFrame } from './compute-frame';
import { createLiveState } from './live-state';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
/** The milliseconds since the formula first computed. */
const COUNTING = 'loopingtimer(1000000)';

const formula = (Expression: string): Binding => ({
  kind: 'Formula',
  props: { Mode: 2, Formula: { Expression } },
});

const counting = (): Item => ({
  kind: 'TextItem',
  props: {
    $type: `${MODELS}.TextItem, SimHub.Plugins`,
    Text: 'written',
    Bindings: { Text: formula(COUNTING) },
  },
});

const screen = (Name: string, props: Partial<Screen> = {}): Screen =>
  asNewScreen({ Name, InGameScreen: true, Items: [asNewItem(counting())], ...props });

const pack = (main: Screen[], inner: Screen[] = []): DashboardPackage => ({
  folderName: 'Main',
  main: { fileName: 'Main.djson', dashboard: { Screens: main }, metadata: null, images: null },
  widgets: [
    { fileName: 'Inner.djson', dashboard: { Screens: inner }, metadata: null, images: null },
  ],
  fonts: [],
  otherFiles: [],
});

/** Plays frames on one live state: of the screen `screenIndex`, or of the automatic choice. */
function player() {
  const state = createLiveState();
  return (
    { main, widgets }: DashboardPackage,
    nowMs: number,
    screenIndex: number | null = null,
  ): DashboardFrame =>
    computeDashboardFrame(
      main,
      widgets,
      'driving',
      screenIndex === null ? null : { file: main, screenIndex },
      { inputs: new Map(), field: [], hardware: new Map() },
      { nowMs, random: () => 0 },
      state,
    );
}

const text = (frame: DashboardFrame): unknown => {
  const props: Record<string, unknown> = { ...frame.live?.screen.Items?.[0]?.props };
  return props['Text'];
};
const shownName = (frame: DashboardFrame) => frame.live?.screen.Name;

describe('what follows a screen', () => {
  it('keeps the refresh limit and the screen formula memory of each screen', () => {
    const held = { MinimumRefreshIntervalMS: 10_000 };
    const start = pack([screen('a'), screen('b', held)]);
    const play = player();
    play(start, 1000, 1);
    play(start, 1100, 0);
    const moved = moveScreen(start, 'Main.djson', 1, 0).dashboardPackage;

    // "b" keeps its last result, and "a" computes as it did.
    expect(text(play(moved, 2000, 0))).toBe('0');
    expect(text(play(moved, 2000, 1))).toBe('900');
  });

  it('keeps a running overlay with its screen', () => {
    const overlay = (Name: string, trigger: string) =>
      screen(Name, {
        IsOverlayLayer: true,
        OverlayMaxDuration: 1,
        OverlayTriggerExpression: { Expression: trigger },
      });
    const start = pack([screen('main'), overlay('first', '1'), overlay('second', '1')]);
    const play = player();
    play(start, 0);
    play(start, 2000);
    // Both have had their time: a neighbour's state would start one again.
    const added = duplicateScreen(start, 'Main.djson', 0, 'x').dashboardPackage;
    expect(play(added, 2100).layers.above).toEqual([]);
    const moved = moveScreen(added, 'Main.djson', 3, 2).dashboardPackage;
    expect(play(moved, 2200).layers.above).toEqual([]);
  });

  it('stays on the chosen screen when screens move, and brings it back after a delete', () => {
    const start = pack([
      screen('a', { ScreenEnabledExpression: { Expression: '0' } }),
      screen('b'),
      screen('c'),
    ]);
    const play = player();
    expect(shownName(play(start, 0))).toBe('b');
    const first = moveScreen(start, 'Main.djson', 2, 0).dashboardPackage;
    expect(shownName(play(first, 100))).toBe('b');

    const without = deleteScreen(first, 'Main.djson', 2).dashboardPackage;
    expect(shownName(play(without, 200))).toBe('c');
    const empty = deleteScreen(
      addScreen(without, 'Main.djson', 'x').dashboardPackage,
      'Main.djson',
      0,
    ).dashboardPackage;
    expect(shownName(play(empty, 300))).toBe('Screen 3');
    // Undone, one delete after the other.
    expect(shownName(play(without, 400))).toBe('c');
    expect(shownName(play(first, 500))).toBe('b');
    expect(text(play(first, 600))).toBe('600');
  });

  it('keeps the page of a widget when its screens are reordered', () => {
    const widget = (props: object): Item =>
      asNewItem({
        kind: 'WidgetItem',
        props: {
          $type: `${MODELS}.WidgetItem, SimHub.Plugins`,
          FileName: 'Inner.djson',
          InitialScreenIndex: 1,
          ...props,
        },
      });
    for (const props of [{ FreezePageChanges: true }, { EnableScreenRolesAndActivation: true }]) {
      const start = pack([screen('main', { Items: [widget(props)] })], [screen('a'), screen('b')]);
      const play = player();
      play(start, 1000);
      const moved = moveScreen(start, 'Inner.djson', 1, 0).dashboardPackage;
      const shown = play(moved, 1500).live?.widgets.get('0');

      expect(shown?.screenIndex).toBe(0);
      expect(shown?.screen.Name).toBe('b');
      expect(shown?.screen.Items?.[0]?.props).toMatchObject({ Text: '500' });
    }
  });
});
