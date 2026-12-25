import { describe, expect, it } from 'vitest';
import type { Item, Screen } from '../model/dashboard';
import { newGroupItem, newLayer } from '../model/new-containers';
import { applyMatrix } from '../renderer/geometry';
import { itemOutlines } from '../renderer/item-outlines';
import { addTarget } from './add-target';

function group(name: string, locked: boolean, children: Item[]): Item {
  const item = newGroupItem(name, { left: 100, top: 50, width: 200, height: 100 });
  return {
    ...item,
    props: { ...item.props, Childrens: children, ...(locked ? { IsFreezed: true } : {}) },
  };
}

const assets = {
  images: new Map(),
  widgets: new Map(),
  widgetScreens: new Map(),
  layerCopies: new Map(),
};

function target(items: Item[], selected: string[]) {
  const screen: Screen = { Items: items };
  const outlines = itemOutlines({ width: 800, height: 480 }, screen, assets);
  const found = addTarget(items, selected, outlines);
  return { ...found, origin: applyMatrix(found.matrix, { x: 0, y: 0 }) };
}

describe('addTarget', () => {
  const inner = () => group('inner', false, []);

  it('is the screen with nothing selected, or a container itself selected', () => {
    const items = [group('g', false, [inner()])];
    expect(target(items, []).container).toBe('');
    expect(target(items, ['0']).container).toBe('');
  });

  it('is the group the selected item is in, in its coordinates', () => {
    const items = [group('g', false, [group('h', false, [inner()])])];
    expect(target(items, ['0.0.0'])).toMatchObject({
      container: '0.0',
      origin: { x: 200, y: 100 },
      locked: null,
    });
  });

  it('is the layer the selected item is in', () => {
    const layer = newLayer('l');
    const items = [{ ...layer, props: { ...layer.props, Childrens: [inner()] } }];
    expect(target(items, ['0.0'])).toMatchObject({ container: '0', origin: { x: 0, y: 0 } });
  });

  it('goes out of a locked container, and names it', () => {
    const items = [group('g', false, [group('safe', true, [inner()])])];
    expect(target(items, ['0.0.0'])).toMatchObject({ container: '0', locked: 'safe' });
    expect(target([group('g', true, [group('h', false, [inner()])])], ['0.0.0'])).toMatchObject({
      container: '',
      locked: 'g',
    });
  });
});
