import { problemItemLabel, type BindingProblem } from '../live/compute-screen';
import { itemsWithPaths, SCREEN } from '../model/containers';
import { ITEM_ID, type Item } from '../model/dashboard';
import { itemBindings } from './item-bindings';

export { itemAtPath } from '../model/containers';

/**
 * The path of the shown screen's item a problem of its frame is about: the item with its id, or for
 * a problem without one, among the items its label names the first bound on the problem's property,
 * else the first one. Null for a problem inside a widget, whose items are not the screen's, or when
 * no item matches.
 */
export function problemItemPath(items: readonly Item[], problem: BindingProblem): string | null {
  if (problem.widget !== undefined) return null;
  const all = itemsWithPaths(items, SCREEN);
  if (problem.itemId !== undefined) {
    return all.find(({ item }) => item[ITEM_ID] === problem.itemId)?.path ?? null;
  }
  const named = all.filter(({ item }) => problemItemLabel(item) === problem.item);
  const bound = named.find(({ item }) =>
    itemBindings(item).some((binding) => binding.property === problem.property),
  );
  return (bound ?? named[0])?.path ?? null;
}

/** The problems of the shown screen's frame naming the item, a widget's left out. */
export function itemProblems(problems: readonly BindingProblem[], item: Item): BindingProblem[] {
  const label = problemItemLabel(item);
  return problems.filter((problem) => problem.widget === undefined && problem.item === label);
}
