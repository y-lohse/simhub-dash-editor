// Adding and deleting the guides of a screen: docs/decisions/0031-guides.md.
import type { Fields, Refusal } from '../model/change-data';
import type { DashboardFile } from '../model/dashboard';
import { screenIdentity } from '../model/screen-identity';
import { baseSize } from '../renderer/item-placement';
import { readGridAxis, toGrid, type GridTexts } from './grid-guides';
import {
  deleteAllGuides,
  guidesOf,
  newGuide,
  withGridGuides,
  withGuide,
  withoutGuide,
  type Guides,
} from './guides';

const AXES = ['x', 'y'] as const;
/** As far as the editor takes a typed position. */
const FURTHEST = 999_999;

export function changeGuides(
  { dashboard }: DashboardFile,
  screenIndex: number,
  guides: Guides,
  data: Fields,
): { guides: Guides } | Refusal {
  const screen = screenIdentity(dashboard.Screens?.[screenIndex], screenIndex);
  if (data.op === 'gridGuides') {
    const size = baseSize(dashboard);
    return size ? fromGrid(size, screen, guides, data) : { error: 'The file has no usable size.' };
  }
  const places: { axis: 'x' | 'y'; at: number }[] = [];
  for (const axis of AXES) {
    const list = data[axis];
    if (list === undefined) continue;
    if (!Array.isArray(list) || !list.length || !list.every(isPosition))
      return { error: `${axis}: expected a list of whole pixels, such as [40, 760].` };
    places.push(...list.map((at) => ({ axis, at })));
  }
  const find = (from: Guides, place: { axis: 'x' | 'y'; at: number }) =>
    guidesOf(from, screen).find(({ axis, at }) => axis === place.axis && at === place.at);
  if (data.op === 'addGuides') {
    if (!places.length) return { error: 'Give x for vertical guides, y for horizontal ones.' };
    return {
      guides: places.reduce(
        (current, place) =>
          find(current, place)
            ? current
            : withGuide(current, screen, newGuide(place.axis, place.at)),
        guides,
      ),
    };
  }
  if (!places.length) return { guides: deleteAllGuides(screen)(guides) };
  let next = guides;
  for (const place of places) {
    if (!find(guides, place)) return { error: `No guide at ${place.axis} ${String(place.at)}.` };
    for (let found = find(next, place); found; found = find(next, place))
      next = withoutGuide(next, screen, found.id);
  }
  return { guides: next };
}

function isPosition(value: unknown): value is number {
  return Number.isInteger(value) && Math.abs(Number(value)) <= FURTHEST;
}

function fromGrid(
  size: { width: number; height: number },
  screen: string,
  guides: Guides,
  data: Fields,
): { guides: Guides } | Refusal {
  const { replace = true } = data;
  if (typeof replace !== 'boolean') return { error: 'replace: expected a boolean.' };
  const problems: string[] = [];
  const read = (length: number, names: Record<keyof GridTexts, string>) => {
    const text = (key: keyof GridTexts) => {
      const value = data[names[key]];
      if (value === undefined) return '';
      // Text that is no whole number either, which the editor's rule refuses.
      return typeof value === 'number' ? String(value) : '?';
    };
    const axis = readGridAxis(length, {
      count: text('count'),
      gap: text('gap'),
      before: text('before'),
      after: text('after'),
    });
    for (const key of ['count', 'gap', 'before', 'after'] as const)
      if (axis.problems[key]) problems.push(`${names[key]}: ${axis.problems[key]}`);
    return axis;
  };
  const columns = read(size.width, {
    count: 'columns',
    gap: 'columnGap',
    before: 'left',
    after: 'right',
  });
  const rows = read(size.height, { count: 'rows', gap: 'rowGap', before: 'top', after: 'bottom' });
  if (problems.length) return { error: problems.join(' ') };
  const grid = toGrid(columns, rows, replace);
  return grid
    ? { guides: withGridGuides(guides, screen, grid.guides, grid.replace) }
    : { error: 'Give a number of columns or rows.' };
}
