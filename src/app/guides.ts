// The lines the user places on a screen to line items up with: docs/decisions/0031-guides.md.
import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { screenIdentity } from '../model/screen-identity';
import type { Axis } from './snap';

export interface Guide {
  /** The same while the guide moves; not saved. */
  readonly id: number;
  /** `x` for a vertical guide at x = `at`, `y` for a horizontal one. */
  readonly axis: Axis;
  /** In whole dashboard pixels. */
  readonly at: number;
}

/** The guides of each screen that has some, by the screen's identity. */
export type Guides = Readonly<Record<string, readonly Guide[]>>;

export const NO_GUIDES: Guides = {};
const NONE: readonly Guide[] = [];

let lastId = 0;

export function newGuide(axis: Axis, at: number): Guide {
  return { id: ++lastId, axis, at };
}

export function guidesOf(guides: Guides, screen: string): readonly Guide[] {
  return guides[screen] ?? NONE;
}

/** Moves the screen's guide with that id, or adds the guide. */
export function withGuide(guides: Guides, screen: string, guide: Guide): Guides {
  const present = guidesOf(guides, screen);
  const before = present.find(({ id }) => id === guide.id);
  if (before === undefined) return { ...guides, [screen]: [...present, guide] };
  if (before.at === guide.at) return guides;
  return { ...guides, [screen]: present.map((other) => (other === before ? guide : other)) };
}

export function withoutGuide(guides: Guides, screen: string, id: number): Guides {
  const present = guidesOf(guides, screen);
  const rest = present.filter((guide) => guide.id !== id);
  return rest.length === present.length ? guides : { ...guides, [screen]: rest };
}

/**
 * Gives the screen the guides of a grid, instead of its own or besides them, where none is at the
 * same place yet. Unchanged when that leaves guides at the same places as before.
 */
export function withGridGuides(
  guides: Guides,
  screen: string,
  grid: readonly Guide[],
  replace: boolean,
): Guides {
  const present = guidesOf(guides, screen);
  const place = ({ axis, at }: Guide) => `${axis} ${String(at)}`;
  const places = (list: readonly Guide[]) => list.map(place).sort().join();
  const taken = new Set(present.map(place));
  const next = replace ? grid : [...present, ...grid.filter((guide) => !taken.has(place(guide)))];
  return places(next) === places(present) ? guides : { ...guides, [screen]: next };
}

export function deleteAllGuides(screen: string): (guides: Guides) => Guides {
  return (guides) => withGridGuides(guides, screen, NONE, true);
}

/** An edit that gives copied screens guides of their own; `copies` pairs each with its original. */
export function copyGuides(
  copies: readonly (readonly [original: string, copy: string])[],
): (guides: Guides) => Guides {
  // Made once, as React may apply an edit twice and both must give the same ids.
  const made = new Map<string, Guide>();
  const copyOf = (copy: string, { id, axis, at }: Guide) => {
    const key = `${copy} ${String(id)}`;
    const guide = made.get(key) ?? newGuide(axis, at);
    made.set(key, guide);
    return guide;
  };
  return (guides) => {
    const copied = copies.flatMap(([original, copy]) => {
      const own = guidesOf(guides, original);
      return own.length === 0 ? [] : [[copy, own.map((guide) => copyOf(copy, guide))] as const];
    });
    return copied.length === 0 ? guides : { ...guides, ...Object.fromEntries(copied) };
  };
}

/** What names the screens of the file in `Guides`, in their order. */
export function screenIdentities(
  { main, widgets }: DashboardPackage,
  fileName: string,
): readonly string[] {
  const file = [main, ...widgets].find((candidate) => candidate.fileName === fileName);
  return (file?.dashboard.Screens ?? []).map(screenIdentity);
}

/** As `copyGuides`, for a duplicated file. */
export function copyFileGuides(
  before: DashboardPackage,
  fileName: string,
  after: DashboardPackage,
  copyName: string,
): (guides: Guides) => Guides {
  const copies = screenIdentities(after, copyName);
  return copyGuides(screenIdentities(before, fileName).map((from, i) => [from, copies[i] ?? from]));
}

/** The guides of one screen as they are saved with the dashboard. */
export interface StoredGuides {
  readonly fileName: string;
  /** The `ScreenId`; the place in the file saved with it when that is missing or repeated. */
  readonly screen: string | number;
  readonly guides: readonly Omit<Guide, 'id'>[];
}

/** What names each screen of the file in `StoredGuides`. */
function storedScreens({ dashboard: { Screens = [] } }: DashboardFile) {
  return Screens.map((screen, index) => {
    const { ScreenId } = screen;
    const own =
      ScreenId !== undefined && Screens.filter((other) => other.ScreenId === ScreenId).length === 1;
    return { name: own ? ScreenId : index, identity: screenIdentity(screen, index) };
  });
}

export function toStoredGuides(
  { main, widgets }: DashboardPackage,
  guides: Guides,
): StoredGuides[] {
  return [main, ...widgets].flatMap((file) =>
    storedScreens(file).flatMap(({ name, identity }) => {
      const own = guidesOf(guides, identity);
      return own.length === 0
        ? []
        : {
            fileName: file.fileName,
            screen: name,
            guides: own.map(({ axis, at }) => ({ axis, at })),
          };
    }),
  );
}

/** Reads what `toStoredGuides` made of the same dashboard, whose screens have new identities. */
export function fromStoredGuides(
  { main, widgets }: DashboardPackage,
  stored: readonly StoredGuides[],
): Guides {
  const read = [main, ...widgets].flatMap((file) =>
    storedScreens(file).flatMap(({ name, identity }) => {
      const own = stored.find(
        ({ fileName, screen }) => fileName === file.fileName && screen === name,
      );
      return own === undefined
        ? []
        : [[identity, own.guides.map(({ axis, at }) => newGuide(axis, at))] as const];
    }),
  );
  return Object.fromEntries(read);
}
