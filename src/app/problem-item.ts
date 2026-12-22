import { problemItemLabel, type BindingProblem } from '../live/compute-screen';
import type { Item } from '../model/dashboard';
import { itemBindings } from './item-bindings';
import { childItems } from './item-summary';

/** The item at `path` (indices joined by `.`, as the live layer writes item paths). */
export function itemAtPath(items: readonly Item[], path: string): Item | undefined {
  let found: Item | undefined;
  let level = items;
  for (const segment of path.split('.')) {
    found = level[Number(segment)];
    if (found === undefined) return undefined;
    level = childItems(found);
  }
  return found;
}

/**
 * The path of the shown screen's item a problem of its frame is about: among the items its label
 * names, the first bound on the problem's property, else the first one. Null for a problem inside
 * a widget, whose items are not the screen's, or when no item matches.
 */
export function problemItemPath(items: readonly Item[], problem: BindingProblem): string | null {
  if (problem.widget !== undefined) return null;
  const named = withPaths(items, '').filter(({ item }) => problemItemLabel(item) === problem.item);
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

function withPaths(items: readonly Item[], prefix: string): { item: Item; path: string }[] {
  return items.flatMap((item, i) => {
    const path = `${prefix}${String(i)}`;
    return [{ item, path }, ...withPaths(childItems(item), `${path}.`)];
  });
}
