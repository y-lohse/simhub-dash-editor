import { describe, expect, it } from 'vitest';
import type { Item } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { dropTarget, type DropTarget } from './drop-target';

const item = (kind: string, Childrens?: object[]) => ({
  $type: `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${kind}, SimHub.Plugins`,
  ...(Childrens !== undefined && { Childrens }),
});
const rectangle = () => item('RectangleItem');

// In the list, front to back:
// 2            rectangle
// 1            group
//   1.1        layer
//     1.1.0    rectangle
//   1.0        rectangle
// 0            empty group
function items(): Item[] {
  const Items = [
    item('GroupItem', []),
    item('GroupItem', [rectangle(), item('Layer', [rectangle()])]),
    rectangle(),
  ];
  const parsed = parseDjson(
    new TextEncoder().encode(JSON.stringify({ Screens: [{ Items }] })),
    'T.djson',
  );
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value.Screens?.[0]?.Items ?? [];
}

function over(path: string, fraction: number, level = 9, open = false): DropTarget {
  return dropTarget(items(), { path, fraction, open }, level);
}
const place = ({ container, index, level }: DropTarget) => [container, index, level];

describe('dropTarget', () => {
  it('puts above a row in front of its item, at its level', () => {
    expect(place(over('2', 0.2))).toEqual(['', 3, 1]);
    expect(place(over('1', 0.2))).toEqual(['', 2, 1]);
    expect(place(over('1.0', 0.4))).toEqual(['1', 1, 2]);
    expect(place(over('1.1.0', 0))).toEqual(['1.1', 1, 3]);
    expect(over('1.1.0', 0)).toMatchObject({ row: '1.1.0', edge: 'top' });
  });

  it('puts below a row behind its item, at its level', () => {
    expect(place(over('2', 0.8))).toEqual(['', 2, 1]);
    expect(place(over('1', 0.9))).toEqual(['', 1, 1]);
    expect(over('2', 0.8)).toMatchObject({ row: '2', edge: 'bottom' });
  });

  it('puts inside a container in front of what it holds', () => {
    expect(place(over('1', 0.5))).toEqual(['1', 2, 2]);
    expect(place(over('1.1', 0.5))).toEqual(['1.1', 1, 3]);
    expect(place(over('0', 0.5))).toEqual(['0', 0, 2]);
  });

  it('puts under an open container inside it, as the line there is', () => {
    expect(place(over('1', 0.9, 1, true))).toEqual(['1', 2, 2]);
  });

  it('lets the pointer choose the level where containers end at one line', () => {
    expect(place(over('1.1.0', 0.8, 3))).toEqual(['1.1', 0, 3]);
    // The layer is not the last of the group, so no further out than it.
    expect(place(over('1.1.0', 0.8, 2))).toEqual(['1', 1, 2]);
    expect(place(over('1.1.0', 0.8, 1))).toEqual(['1', 1, 2]);
    expect(place(over('1.0', 0.8, 2))).toEqual(['1', 0, 2]);
    expect(place(over('1.0', 0.8, 1))).toEqual(['', 1, 1]);
    expect(place(over('1.0', 0.8, 0))).toEqual(['', 1, 1]);
  });

  it('puts behind everything below the last row', () => {
    expect(place(dropTarget(items(), null, 3))).toEqual(['', 0, 1]);
  });
});
