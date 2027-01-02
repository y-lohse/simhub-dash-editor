// The dashboard's fonts as one list, and the changes to it: docs/decisions/0032-google-fonts.md.
import type { DashboardPackage, FontFile, PackageFile } from './dashboard';
import { cleanName } from './edit-images';
import { fontInfo } from './font-info';
import { namesInFile, type NameRef } from './names-in-files';

export interface FontFamily {
  /** The family in the files; the file's name for one that cannot be read. */
  readonly family: string;
  /** What `Font` names it by. */
  readonly name: string;
  /** `name`, when the dashboard has another font that SimHub joins with this one under it. */
  readonly joined: string | null;
  readonly files: readonly FontFile[];
  readonly readable: boolean;
}

export interface DashboardFont extends FontFamily {
  readonly uses: readonly NameRef[];
}

/** One entry for each family, in file order. */
export function fontFamilies(fonts: readonly FontFile[]): FontFamily[] {
  const families = new Map<
    string,
    { family: string; simhub: string; files: FontFile[]; readable: boolean }
  >();
  for (const file of fonts) {
    const info = fontInfo(file.bytes);
    // A path cannot be a family of a readable font too.
    const key = info === null ? `/${file.path}` : info.family.toLowerCase();
    const known = families.get(key);
    if (known !== undefined) known.files.push(file);
    else {
      const family = info?.family ?? baseName(file.path);
      const simhub = info?.simhubFamily ?? family;
      families.set(key, { family, simhub, files: [file], readable: info !== null });
    }
  }
  const all = [...families.values()];
  return all.map(({ simhub, ...entry }) => {
    const same = all.filter(
      (other) => other.readable && other.simhub.toLowerCase() === simhub.toLowerCase(),
    );
    const joined = entry.readable && same.length > 1;
    return { ...entry, name: simhub, joined: joined ? simhub : null };
  });
}

export function offeredFonts(fonts: readonly FontFile[]): string[] {
  const names = new Set(fontFamilies(fonts).map(({ name }) => name));
  return [...names].sort((a, b) => a.localeCompare(b));
}

export function listFonts({ main, widgets, fonts }: DashboardPackage): DashboardFont[] {
  const files = [main, ...widgets];
  const refs = files.flatMap((file) => namesInFile(file, files, /^Font$/, null));
  const families = fontFamilies(fonts);
  const uses = new Map<FontFamily, NameRef[]>(families.map((family) => [family, []]));
  for (const ref of refs) {
    const name = ref.name.toLowerCase();
    const readable = families.filter((family) => family.readable);
    const own = readable.filter(({ family }) => family.toLowerCase() === name);
    const named =
      own.length > 0 ? own : readable.filter((family) => family.name.toLowerCase() === name);
    for (const family of named) uses.get(family)?.push(ref);
  }
  return families.map((family) => ({ ...family, uses: uses.get(family) ?? [] }));
}

/** What the user chose for one family: files to take out and files to put in. */
export interface FontChange {
  /** Paths of files of the dashboard. */
  readonly remove: readonly string[];
  /** Named as they are at their source. */
  readonly add: readonly PackageFile[];
  /** The text of the licence of the added files; null when it has none of its own. */
  readonly licence: { readonly kind: LicenceKind; readonly bytes: Uint8Array } | null;
}

export type LicenceKind = 'OFL' | 'LICENSE' | 'UFL';
const LICENCES: readonly LicenceKind[] = ['OFL', 'LICENSE', 'UFL'];

const licenceSuffix = (kind: LicenceKind) => ` ${kind}.txt`;
const licencePath = (family: string, kind: LicenceKind) =>
  cleanName(family, 'Font') + licenceSuffix(kind);

export function isFontLicence(path: string): boolean {
  return !path.includes('/') && LICENCES.some((kind) => path.endsWith(licenceSuffix(kind)));
}

/** Where the dashboard keeps a font file called `fileName`: Google's own name for a download. */
export function fontPath(fileName: string): string {
  const stem = fileName
    .replace(/^.*[\\/]/, '')
    .replace(/\.ttf$/i, '')
    .replace(/\[([^\]]*)\]/, '-VariableFont_$1');
  return `_SHFonts/${cleanName(stem, 'font')}.ttf`;
}

/** The font list after `change`; the same list when it changes nothing. */
export function changedFonts(fonts: FontFile[], { remove, add }: FontChange): FontFile[] {
  const kept = fonts.filter(({ path }) => !remove.includes(path));
  const next = [...kept];
  for (const { path: fileName, bytes } of add) {
    if (next.some((font) => sameBytes(font.bytes, bytes))) continue;
    const wanted = fontPath(fileName);
    const taken = new Set(next.map(({ path }) => path.toLowerCase()));
    let path = wanted;
    for (let number = 2; taken.has(path.toLowerCase()); number++) {
      path = wanted.replace(/\.ttf$/, ` ${String(number)}.ttf`);
    }
    next.push({ path, bytes, family: fontInfo(bytes)?.family ?? null });
  }
  return next.length === fonts.length && next.every((font, i) => font === fonts[i]) ? fonts : next;
}

export function changeFonts(
  dashboardPackage: DashboardPackage,
  change: FontChange,
): DashboardPackage {
  const fonts = changedFonts(dashboardPackage.fonts, change);
  if (fonts === dashboardPackage.fonts) return dashboardPackage;
  const left = new Set(fontFamilies(fonts).map(({ family }) => family.toLowerCase()));
  // A licence goes with the last file of its family.
  const gone = new Set(
    fontFamilies(dashboardPackage.fonts)
      .filter(({ family }) => !left.has(family.toLowerCase()))
      .flatMap(({ family }) => LICENCES.map((kind) => licencePath(family, kind))),
  );
  const otherFiles = dashboardPackage.otherFiles.filter(({ path }) => !gone.has(path));
  const family = change.add.map(({ bytes }) => fontInfo(bytes)?.family).find((name) => name);
  if (change.licence !== null && family !== undefined) {
    const path = licencePath(family, change.licence.kind);
    if (!otherFiles.some((file) => file.path.toLowerCase() === path.toLowerCase())) {
      otherFiles.push({ path, bytes: change.licence.bytes });
    }
  }
  return { ...dashboardPackage, fonts, otherFiles };
}

/** The package without the files of a font; what names it keeps the name. */
export function deleteFont(
  dashboardPackage: DashboardPackage,
  { files }: Pick<FontFamily, 'files'>,
): DashboardPackage {
  return changeFonts(dashboardPackage, {
    remove: files.map(({ path }) => path),
    add: [],
    licence: null,
  });
}

/** What `Font` names the family of the file holding `bytes` by; null when no file does. */
export function fontNameOf(fonts: readonly FontFile[], bytes: Uint8Array): string | null {
  return (
    fontFamilies(fonts).find(({ files }) => files.some((file) => sameBytes(file.bytes, bytes)))
      ?.name ?? null
  );
}

function baseName(path: string): string {
  return path.replace(/^.*\//, '');
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a === b || (a.length === b.length && a.every((byte, i) => byte === b[i]));
}
