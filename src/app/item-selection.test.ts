import { describe, expect, it } from 'vitest';
import type { Item } from '../model/dashboard';
import { childHolding, clickTarget, itemsIn, rangeTo, SCREEN, toggled } from './item-selection';

describe('clickTarget', () => {
  it('is the outermost item while nothing deeper is selected', () => {
    expect(clickTarget(SCREEN, '3')).toBe('3');
    expect(clickTarget(SCREEN, '1.0.2')).toBe('1');
  });

  it('stays in the container of the selection, or goes out as far as needed', () => {
    expect(clickTarget('1', '1.0.2')).toBe('1.0');
    expect(clickTarget('1.0', '1.0.2')).toBe('1.0.2');
    expect(clickTarget('1.0', '1.3.4')).toBe('1.3');
    expect(clickTarget('1.0', '10.0.2')).toBe('10');
    // The container itself.
    expect(clickTarget('1.0', '1.0')).toBe('1.0');
    expect(clickTarget('1', '1')).toBe('1');
  });
});

describe('childHolding', () => {
  it('is the item directly in the container, null outside it', () => {
    expect(childHolding('1', '1.12.3')).toBe('1.12');
    expect(childHolding('1', '12.3')).toBeNull();
    expect(childHolding('1', '1')).toBeNull();
  });
});

describe('toggled', () => {
  it('adds and removes an item of the same container', () => {
    expect(toggled([], '2')).toEqual(['2']);
    expect(toggled(['1.0'], '1.2')).toEqual(['1.0', '1.2']);
    expect(toggled(['1.0', '1.2'], '1.0')).toEqual(['1.2']);
  });

  it('starts over with an item of another container', () => {
    expect(toggled(['1.0', '1.2'], '2')).toEqual(['2']);
    expect(toggled(['1'], '1.2')).toEqual(['1.2']);
  });
});

describe('rangeTo', () => {
  it('selects from the item chosen last, which the next range starts from too', () => {
    const down = rangeTo(['1.0', '1.3'], '1.5');
    expect(down).toEqual(['1.4', '1.5', '1.3']);
    expect(rangeTo(down, '1.1')).toEqual(['1.1', '1.2', '1.3']);
    expect(rangeTo(['9'], '11')).toEqual(['10', '11', '9']);
  });

  it('selects one item without a start in the same container', () => {
    expect(rangeTo([], '1.1')).toEqual(['1.1']);
    expect(rangeTo(['3'], '1.1')).toEqual(['1.1']);
  });
});

describe('itemsIn', () => {
  it('lists the items of the screen or of a container', () => {
    const text: Item = {
      kind: 'TextItem',
      props: {
        $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins',
      },
    };
    const layer: Item = {
      kind: 'Layer',
      props: {
        $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.Layer, SimHub.Plugins',
        Childrens: [text, text],
      },
    };
    const items: Item[] = [text, layer];
    expect(itemsIn(items, SCREEN)).toEqual(['0', '1']);
    expect(itemsIn(items, '1')).toEqual(['1.0', '1.1']);
    expect(itemsIn(items, '0')).toEqual([]);
    expect(itemsIn(items, '7')).toEqual([]);
  });
});
