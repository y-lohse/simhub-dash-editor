import { isLibraryImage, namedImage } from './button-item';
import { childItems } from './containers';
import { unzipSync } from 'fflate';
import type {
  Dashboard,
  DashboardFile,
  DashboardMetadata,
  DashboardPackage,
  FontFile,
  Item,
  PackageFile,
} from './dashboard';
import type { DashboardFiles, DjsonFiles } from './dashboard-files';
import { asNewFile } from './file-identity';
import { readFontFamily } from './font-family';
import { parseDjson, parseMetadata, type JsonFileErrorKind } from './parse-djson';

export type ParseResult =
  | { ok: true; dashboardPackage: DashboardPackage; warnings: string[] }
  | { ok: false; error: { kind: JsonFileErrorKind; message: string } };

/**
 * Builds the model from the files of a dashboard. An unreadable main dashboard, or any `.djson` in
 * the legacy format (decision 0003), is an error; any other file that cannot be read is reported and
 * kept unchanged in `otherFiles`.
 */
export function parseDashboardFiles(files: DashboardFiles): ParseResult {
  const main = parseDashboardFile(files.main);
  if (!main.ok) return main;
  const warnings = [...main.warnings];
  const otherFiles = [...files.otherFiles, ...main.keptFiles];

  const widgets: DashboardFile[] = [];
  for (const widgetFiles of files.widgets) {
    const widget = parseDashboardFile(widgetFiles);
    if (widget.ok) {
      widgets.push(widget.file);
      warnings.push(...widget.warnings);
      otherFiles.push(...widget.keptFiles);
    } else if (widget.error.kind === 'legacy-format') {
      return widget;
    } else {
      warnings.push(`${widget.error.message} It is kept unchanged.`);
      otherFiles.push(...allFilesOf(widgetFiles));
    }
  }

  const widgetFileNames = files.widgets.map((widget) => `${widget.name}.djson`);
  for (const file of [main.file, ...widgets]) {
    warnings.push(...missingWidgetWarnings(file, widgetFileNames));
  }

  const fonts = files.fonts.map((font): FontFile => ({
    ...font,
    family: readFontFamily(font.bytes),
  }));
  for (const font of fonts) {
    if (font.family === null) {
      warnings.push(`"${font.path}" cannot be read as a font; it is kept unchanged.`);
    }
  }

  return {
    ok: true,
    dashboardPackage: {
      folderName: files.folderName ?? files.main.name,
      main: main.file,
      widgets,
      fonts,
      otherFiles,
    },
    warnings,
  };
}

type DashboardFileResult =
  | { ok: true; file: DashboardFile; warnings: string[]; keptFiles: PackageFile[] }
  | { ok: false; error: { kind: JsonFileErrorKind; message: string } };

function parseDashboardFile(files: DjsonFiles): DashboardFileResult {
  const fileName = `${files.name}.djson`;
  const parsed = parseDjson(files.djson.bytes, fileName);
  if (!parsed.ok) return parsed;
  const dashboard = parsed.value;
  const warnings = [...parsed.warnings];
  const keptFiles = [files.carclasses, files.thumbnail, ...files.screenPreviews].filter(
    (file) => file !== undefined,
  );

  let metadata: DashboardMetadata | null = null;
  if (files.metadata !== undefined) {
    const result = parseMetadata(files.metadata.bytes, files.metadata.path);
    if (result.ok) {
      metadata = result.value;
      warnings.push(...result.warnings);
    } else {
      warnings.push(`${result.error.message} It is kept unchanged.`);
      keptFiles.push(files.metadata);
    }
  }

  let images: PackageFile[] | null = null;
  if (files.ressources !== undefined) {
    const entries = unzipRessources(files.ressources.bytes);
    if (entries === undefined) {
      warnings.push(
        `"${files.ressources.path}" cannot be read: it is not a zip file. Its images are missing; ` +
          'the file is kept unchanged.',
      );
      keptFiles.push(files.ressources);
    } else {
      images = entries;
    }
  }
  warnings.push(
    ...imageWarnings(fileName, dashboard, images ?? [], files.ressources !== undefined),
  );

  const file = asNewFile({ fileName, dashboard, metadata, images });
  return { ok: true, file, warnings, keptFiles };
}

function allFilesOf(files: DjsonFiles): PackageFile[] {
  return [
    files.djson,
    files.metadata,
    files.ressources,
    files.carclasses,
    files.thumbnail,
    ...files.screenPreviews,
  ].filter((file) => file !== undefined);
}

function unzipRessources(bytes: Uint8Array): PackageFile[] | undefined {
  try {
    return Object.entries(unzipSync(bytes))
      .filter(([path]) => !path.endsWith('/') && !path.endsWith('\\'))
      .map(([path, entryBytes]) => ({ path, bytes: entryBytes }));
  } catch {
    return undefined;
  }
}

/** Images[] descriptors name their `.ressources` entry `<Name><Extension>` (docs/format/package.md). */
function imageWarnings(
  fileName: string,
  dashboard: Dashboard,
  images: PackageFile[],
  hasRessources: boolean,
): string[] {
  const warnings: string[] = [];
  const ressources = `${fileName}.ressources`;
  const described = new Set<string>();
  const imageNames = new Set<string>();
  (dashboard.Images ?? []).forEach((descriptor, index) => {
    if (descriptor.Name === undefined || descriptor.Extension === undefined) {
      warnings.push(
        `${fileName}: image ${String(index + 1)} in Images has no Name or Extension, so its file cannot be found.`,
      );
      return;
    }
    imageNames.add(descriptor.Name);
    const entryName = `${descriptor.Name}${descriptor.Extension}`;
    described.add(entryName);
    const image = images.find((candidate) => candidate.path === entryName);
    if (image === undefined) {
      warnings.push(
        hasRessources
          ? `${fileName}: image "${descriptor.Name}" is missing: "${ressources}" has no "${entryName}".`
          : `${fileName}: image "${descriptor.Name}" is missing: there is no "${ressources}".`,
      );
    } else if (descriptor.Length !== undefined && descriptor.Length !== image.bytes.length) {
      warnings.push(
        `${fileName}: image "${descriptor.Name}" is ${String(image.bytes.length)} bytes in ` +
          `"${ressources}" but Images says ${String(descriptor.Length)}.`,
      );
    }
  });
  for (const image of images) {
    if (!described.has(image.path)) {
      warnings.push(
        `${fileName}: "${image.path}" in "${ressources}" is not listed in Images; it is kept unchanged.`,
      );
    }
  }
  forEachItem(dashboard, (item) => {
    if (item.kind === 'ImageItem') {
      const image = item.props.Image;
      if (image !== undefined && image !== '' && !imageNames.has(image)) {
        warnings.push(
          `${fileName}: image item ${itemName(item)} shows "${image}", which is not in Images.`,
        );
      }
    }
    if (item.kind !== 'ButtonItem') return;
    for (const image of [item.props.Image, item.props.PressedImage].map(namedImage)) {
      if (image !== undefined && !isLibraryImage(image) && !imageNames.has(image)) {
        warnings.push(
          `${fileName}: button ${itemName(item)} shows "${image}", which is not in Images.`,
        );
      }
    }
  });
  return warnings;
}

/** Widget file names are matched without regard to case (docs/format/package.md). */
function missingWidgetWarnings(file: DashboardFile, widgetFileNames: string[]): string[] {
  const known = new Set(widgetFileNames.map((name) => name.toLowerCase()));
  const warnings: string[] = [];
  forEachItem(file.dashboard, (item) => {
    if (item.kind !== 'WidgetItem') return;
    const fileName = item.props.FileName;
    if (fileName !== undefined && fileName !== '' && !known.has(fileName.toLowerCase())) {
      warnings.push(
        `${file.fileName}: widget item ${itemName(item)} uses "${fileName}", which is not in the dashboard folder.`,
      );
    }
  });
  return warnings;
}

function itemName(item: Item): string {
  const name = item.props['Name'];
  return typeof name === 'string' && name !== '' ? `"${name}"` : '(unnamed)';
}

function forEachItem(dashboard: Dashboard, visit: (item: Item) => void): void {
  const walk = (items: Item[] | undefined): void => {
    for (const item of items ?? []) {
      visit(item);
      walk(childItems(item));
    }
  };
  for (const screen of dashboard.Screens ?? []) walk(screen.Items);
}
