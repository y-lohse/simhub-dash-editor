// Where a dashboard names its images: docs/format/simhub-item-model.md, "Keys that name an image".
import { isLibraryImage } from './button-item';
import type { Dashboard, DashboardFile, DashboardPackage, Item } from './dashboard';
import { namesInFile, type NameRef } from './names-in-files';

export const IMAGE_KEY = /image/i;

/** Every name of an image the package writes, in file order. */
export function imageRefs({ main, widgets }: DashboardPackage): NameRef[] {
  const files = [main, ...widgets];
  return files.flatMap((file) => fileImageRefs(file, files));
}

/** As `imageRefs`, for what one file holds; a value passed to a widget is looked up in the widget. */
export function fileImageRefs(file: DashboardFile, files: readonly DashboardFile[]): NameRef[] {
  return namesInFile(file, files, IMAGE_KEY, 'Background').filter(
    ({ name }) => name !== 'None' && !isLibraryImage(name),
  );
}

/** What the written settings naming `from` become: another name, or nothing (the key is removed). */
export function withImageName(dashboard: Dashboard, from: string, to: string | null): Dashboard {
  const Screens = dashboard.Screens?.map((screen) => {
    const items = screen.Items === undefined ? undefined : renamed(screen.Items, from, to);
    const own = screen.Background === from;
    if (!own && items === screen.Items) return screen;
    const next = { ...screen };
    if (items !== undefined) next.Items = items;
    if (own) {
      if (to === null) delete next.Background;
      else next.Background = to;
    }
    return next;
  });
  return Screens === undefined || Screens.every((screen, i) => screen === dashboard.Screens?.[i])
    ? dashboard
    : { ...dashboard, Screens };
}

/** `items` with every setting naming `from` renamed or removed; the same array when none does. */
export function itemsWithImageName(items: Item[], from: string, to: string | null): Item[] {
  return renamed(items, from, to);
}

// Copies with spread, which keeps the order of keys and the symbol keys (decision 0005).
function renamed<T>(value: T, from: string, to: string | null): T;
function renamed(value: unknown, from: string, to: string | null): unknown {
  if (Array.isArray(value)) {
    const list: unknown[] = value;
    const next = list.map((inner) => renamed(inner, from, to));
    return next.every((inner, i) => inner === list[i]) ? list : next;
  }
  if (!isObject(value)) return value;
  let copy: Record<string, unknown> | null = null;
  for (const [key, inner] of Object.entries(value)) {
    const named = inner === from && IMAGE_KEY.test(key);
    const next = named ? to : renamed(inner, from, to);
    if (next === inner) continue;
    copy ??= { ...value };
    if (named && to === null) Reflect.deleteProperty(copy, key);
    else copy[key] = next;
  }
  return copy ?? value;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
