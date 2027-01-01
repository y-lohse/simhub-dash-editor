import type { Item } from '../model/dashboard';
import { itemFormula, withItemFormula, withoutItemFormula } from '../model/item-formulas';

/**
 * The item after `update`, a change of the formula of `property` other than of its text, such as
 * choosing a colour scale. A setting without a formula gets an empty one to change; one `added` in
 * this session that ends up empty, with no scale, is taken away again.
 */
export function rewrittenFormula(
  item: Item,
  property: string,
  added: boolean,
  update: (item: Item, property: string) => Item,
): Item {
  const from =
    itemFormula(item, property) === undefined ? withItemFormula(item, property, '') : item;
  const next = update(from, property);
  if (next === from) return item;
  const binding = itemFormula(next, property);
  const empty =
    added && binding?.kind === 'Formula' && (binding.props.Formula?.Expression ?? '') === '';
  return empty ? withoutItemFormula(next, property) : next;
}
