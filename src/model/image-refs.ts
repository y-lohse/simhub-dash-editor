// Where a dashboard names its images: docs/format/simhub-item-model.md, "Keys that name an image".
import { stringLiterals } from '../formula/string-literals';
import { isLibraryImage } from './button-item';
import type { Dashboard, DashboardFile, DashboardPackage, Item } from './dashboard';

export interface ImageRef {
  /** The dashboard file whose `Images` the name is looked up in. */
  readonly file: string;
  readonly name: string;
  /** Written inside a formula, which no rename rewrites. */
  readonly formula: boolean;
  /** e.g. `Dash.djson › Main › “gear” › Image` */
  readonly place: string;
}

const IMAGE_KEY = /image/i;

/** Every name of an image the package writes, in file order. */
export function imageRefs({ main, widgets }: DashboardPackage): ImageRef[] {
  const files = [main, ...widgets];
  return files.flatMap((file) => fileImageRefs(file, files));
}

/** As `imageRefs`, for what one file holds; a value passed to a widget is looked up in the widget. */
export function fileImageRefs(file: DashboardFile, files: readonly DashboardFile[]): ImageRef[] {
  const found: ImageRef[] = [];
  const add = (into: string, name: string, formula: boolean, place: readonly string[]) => {
    if (name === '' || name === 'None' || isLibraryImage(name)) return;
    found.push({ file: into, name, formula, place: place.join(' › ') });
  };
  const formulas = (value: unknown, into: string, place: readonly string[]) => {
    if (!isObject(value)) return;
    const { Expression, PreExpression, Interpreter } = value;
    if (typeof Expression === 'string') {
      const source =
        typeof PreExpression === 'string' ? `${PreExpression}\n${Expression}` : Expression;
      const literals =
        (Interpreter ?? 0) === 0 ? (stringLiterals(Expression) ?? quoted(source)) : quoted(source);
      for (const name of literals) add(into, name, true, place);
      return;
    }
    for (const inner of Object.values(value)) formulas(inner, into, place);
  };
  const walk = (value: unknown, into: string, place: readonly string[]) => {
    if (Array.isArray(value)) {
      for (const inner of value) walk(inner, into, place);
      return;
    }
    if (!isObject(value)) return;
    const { Name, $type, FileName } = value;
    const here =
      typeof $type === 'string' && typeof Name === 'string' ? [...place, `“${Name}”`] : place;
    for (const [key, inner] of Object.entries(value)) {
      if (typeof inner === 'string') {
        if (IMAGE_KEY.test(key)) add(into, inner, false, [...here, key]);
      } else if (key === 'Bindings' && isObject(inner)) {
        for (const [property, binding] of Object.entries(inner)) {
          if (IMAGE_KEY.test(property)) formulas(binding, into, [...here, `${property} formula`]);
        }
      } else if (key === 'Variables' && typeof FileName === 'string') {
        const target = files.find(
          (other) => other.fileName.toLowerCase() === FileName.toLowerCase(),
        );
        walk(inner, target?.fileName ?? into, here);
      } else if (key === 'ValueExpression') {
        const { VariableName } = value;
        formulas(inner, into, [
          ...here,
          `variable ${typeof VariableName === 'string' ? VariableName : ''}`,
        ]);
      } else {
        walk(inner, into, here);
      }
    }
  };

  const { fileName, dashboard } = file;
  walk(dashboard.Variables, fileName, [fileName]);
  (dashboard.Screens ?? []).forEach((screen, index) => {
    const place = [fileName, screen.Name ?? `Screen ${String(index + 1)}`];
    if (screen.Background !== undefined) {
      add(fileName, screen.Background, false, [...place, 'Background']);
    }
    walk(screen.Items, fileName, place);
  });
  return found;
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

/** The strings a text that is not NCalc writes between quotes. */
function quoted(source: string): string[] {
  return [...source.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)].map((match) => match[2] ?? '');
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
