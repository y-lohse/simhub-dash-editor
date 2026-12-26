import { describe, expect, it } from 'vitest';
import type { Item } from '../model/dashboard';
import { itemRows, sameRows } from './item-rows';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

const rectangle = (props: object): Item => ({
  kind: 'RectangleItem',
  props: { $type: `${MODELS}.RectangleItem, SimHub.Plugins`, ...props },
});
const group = (props: object, Childrens: Item[]): Item => ({
  kind: 'GroupItem',
  props: { $type: `${MODELS}.GroupItem, SimHub.Plugins`, Childrens, ...props },
});
const tree = (child: object, container: object = {}) => [
  group({ Name: 'outer', ...container }, [group({ Name: 'inner' }, [rectangle(child)])]),
];

describe('itemRows', () => {
  it('names the outermost locked container of an item', () => {
    const [outer] = itemRows(tree({ Name: 'a' }, { IsFreezed: true }));
    expect(outer?.lockedBy).toBeNull();
    expect(outer?.children[0]?.children[0]).toMatchObject({ path: '0.0.0', lockedBy: 'outer' });
  });

  it('gives equal rows for a change of nothing the list shows', () => {
    expect(
      sameRows(itemRows(tree({ Name: 'a', Left: 1 })), itemRows(tree({ Name: 'a', Left: 2 }))),
    ).toBe(true);
  });

  it.each([
    ['a name', tree({ Name: 'b' })],
    ['a lock', tree({ Name: 'a', IsFreezed: true })],
    ["a container's lock", tree({ Name: 'a' }, { IsFreezed: true })],
    [
      'a formula',
      tree({
        Name: 'a',
        Bindings: { Left: { kind: 'Formula', props: { Mode: 2, Formula: { Expression: '1' } } } },
      }),
    ],
    ['a removed item', [group({ Name: 'outer' }, [group({ Name: 'inner' }, [])])]],
  ])('gives other rows for %s', (_, changed) => {
    expect(sameRows(itemRows(tree({ Name: 'a' })), itemRows(changed))).toBe(false);
  });
});
