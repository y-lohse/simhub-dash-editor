import { describe, expect, it } from 'vitest';
import type { DashboardFile, Item, WidgetItem } from './dashboard';
import { widgetCycle, withWidgetFile } from './widget-files';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

function widget(FileName: string, InitialScreenIndex?: number): WidgetItem {
  return {
    kind: 'WidgetItem',
    props: {
      $type: `${MODELS}.WidgetItem, SimHub.Plugins`,
      FileName,
      ...(InitialScreenIndex === undefined ? {} : { InitialScreenIndex }),
    },
  };
}

const inGroup = (item: Item): Item => ({
  kind: 'GroupItem',
  props: {
    $type: `${MODELS}.GroupItem, SimHub.Plugins`,
    Childrens: [
      { kind: 'Layer', props: { $type: `${MODELS}.Layer, SimHub.Plugins`, Childrens: [item] } },
    ],
  },
});

function file(fileName: string, ...screens: Item[][]): DashboardFile {
  return {
    fileName,
    dashboard: { Screens: screens.map((Items) => ({ Items })) },
    metadata: null,
    images: null,
  };
}

// Outer shows Inner, from a later screen and inside containers; Inner shows Leaf.
const widgets = [
  file('Outer.djson', [], [inGroup(widget('inner.djson'))]),
  file('Inner.djson', [widget('Leaf.djson')]),
  file('Leaf.djson', [], []),
  file('One.djson', []),
];

describe('a widget cycle', () => {
  it('is found directly and through other widgets, without regard to case', () => {
    expect(widgetCycle(widgets, 'Leaf.djson', 'LEAF.djson')).toEqual(['LEAF.djson']);
    expect(widgetCycle(widgets, 'Leaf.djson', 'Outer.djson')).toEqual([
      'Outer.djson',
      'Inner.djson',
      'Leaf.djson',
    ]);
    expect(widgetCycle(widgets, 'Outer.djson', 'Leaf.djson')).toBeNull();
    expect(widgetCycle(widgets, 'Main.djson', 'Outer.djson')).toBeNull();
  });

  it('is refused', () => {
    const item = widget('One.djson');
    expect(withWidgetFile(item, 'Leaf.djson', 'Outer.djson', widgets)).toBe(item);
    expect(withWidgetFile(item, 'Leaf.djson', 'Leaf.djson', widgets)).toBe(item);
  });

  it('does not loop on files that already contain each other', () => {
    const looped = [file('A.djson', [widget('B.djson')]), file('B.djson', [widget('A.djson')])];
    expect(widgetCycle(looped, 'Main.djson', 'A.djson')).toBeNull();
  });
});

describe('changing the widget file', () => {
  const chosen = (index: number | undefined, name: string) =>
    withWidgetFile(widget('One.djson', index), 'Main.djson', name, widgets).props;

  it('keeps a first screen the new file has, and no first screen', () => {
    expect(chosen(1, 'Leaf.djson')).toMatchObject({
      FileName: 'Leaf.djson',
      InitialScreenIndex: 1,
    });
    expect(chosen(undefined, 'Leaf.djson')).not.toHaveProperty('InitialScreenIndex');
  });

  it('goes back to the first screen when the new file lacks the one named', () => {
    expect(chosen(1, 'Inner.djson').InitialScreenIndex).toBe(0);
    expect(chosen(-1, 'Inner.djson').InitialScreenIndex).toBe(0);
  });

  it('changes nothing when the same file is chosen', () => {
    const item = widget('One.djson', 5);
    expect(withWidgetFile(item, 'Main.djson', 'One.djson', widgets)).toBe(item);
  });
});
