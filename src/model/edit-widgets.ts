// Edits that add, rename, duplicate and delete the widget files of a dashboard:
// docs/format/package.md, "Widget files", and docs/decisions/0026-managing-widgets.md. Each gives the
// whole change, so it is one undo step.
import { childItems, withChildItems, isContainer } from './containers';
import { newGuid, shownWidgets, simHubIdRenewal, widgetLoop } from './copy-items';
import type {
  Dashboard,
  DashboardFile,
  DashboardPackage,
  Item,
  PackageFile,
  Screen,
} from './dashboard';
import { asNewFile, fileIdentity, fileWithIdentity } from './file-identity';
import { asNewItem } from './item-identity';
import {
  dashboardNameProblem,
  newDashboard,
  newMetadata,
  type NewDashboard,
} from './new-dashboard';
import { withDashboard } from './rename-variable';
import { withScreenMetadata } from './screen-metadata';
import { asNewScreen } from './screen-identity';
import { asNewVariable } from './variable-identity';

const EXTENSION = '.djson';

/** The widget's name: its file name without the extension. */
export function widgetName(fileName: string): string {
  return fileName.toLowerCase().endsWith(EXTENSION)
    ? fileName.slice(0, -EXTENSION.length)
    : fileName;
}

/**
 * Why a widget cannot be called `name`; null when it can. `current` is the file being renamed, null
 * for a new one.
 */
export function widgetNameProblem(
  dashboardPackage: DashboardPackage,
  name: string,
  current: string | null,
): string | null {
  const invalid = dashboardNameProblem(name);
  if (invalid !== null) return invalid;
  if (name.toLowerCase().includes(EXTENSION)) {
    return `Leave out “${EXTENSION}”: the file gets it by itself.`;
  }
  const taken = nameTaken(dashboardPackage, name, current);
  if (taken !== null || current === null) return taken;
  const fileName = `${name}${EXTENSION}`;
  // Items may name a widget the dashboard lacks; they would show this one.
  return !sameName(fileName, current) &&
    widgetLoop(dashboardPackage, fileName, itemsOf(fileNamed(dashboardPackage, current))) !== null
    ? `This widget shows items that already name “${fileName}”, so it would contain itself.`
    : null;
}

function nameTaken(
  dashboardPackage: DashboardPackage,
  name: string,
  current: string | null,
): string | null {
  const { folderName, main, widgets, otherFiles } = dashboardPackage;
  const fileName = `${name}${EXTENSION}`;
  if (sameName(main.fileName, fileName)) return `“${name}” is the dashboard itself.`;
  // Import takes a file named after the folder for the dashboard.
  if (sameName(folderName, name)) {
    return `“${name}” is the dashboard's folder, and its file would be taken for the dashboard.`;
  }
  const others = widgets.filter((file) => file.fileName !== current);
  if (others.some((file) => sameName(file.fileName, fileName))) {
    return `There is already a widget called “${name}”.`;
  }
  const own = current === null ? [] : filesBelonging(otherFiles, current);
  const left = otherFiles.filter((file) => !own.includes(file));
  return left.some(({ path }) => sameName(path, fileName)) ||
    filesBelonging(left, fileName).length > 0
    ? `The dashboard already has other files named after “${fileName}”.`
    : null;
}

/**
 * A new, empty widget. The name and size must have passed `widgetNameProblem` and
 * `parseDashboardSize`.
 */
export function addWidget(
  dashboardPackage: DashboardPackage,
  options: NewDashboard,
): DashboardPackage {
  const { main } = newDashboard(options);
  const Metadata = { ...main.dashboard.Metadata };
  // Only the dashboard itself has one.
  delete Metadata.Title;
  return withWidget(dashboardPackage, {
    ...main,
    dashboard: { ...main.dashboard, Metadata },
    metadata: null,
  });
}

export interface WidgetRenamed {
  readonly dashboardPackage: DashboardPackage;
  /** The widget items whose file a formula gives, which may still give the old name. */
  readonly byFormula: readonly string[];
}

/** The package with the widget called `name`, in its own files and in every item that shows it. */
export function renameWidget(
  dashboardPackage: DashboardPackage,
  fileName: string,
  name: string,
): WidgetRenamed {
  const file = fileNamed(dashboardPackage, fileName);
  const renamed = `${name}${EXTENSION}`;
  if (renamed === fileName) return { dashboardPackage, byFormula: [] };
  const { main, widgets, otherFiles } = dashboardPackage;
  const belonging = filesBelonging(otherFiles, fileName);
  const byFormula: string[] = [];
  const shown = new Map([[fileName.toLowerCase(), renamed]]);
  const update = (each: DashboardFile) =>
    withShownFiles(each, shown, (place) => {
      byFormula.push(place);
    });
  return {
    dashboardPackage: {
      ...dashboardPackage,
      main: update(main),
      widgets: inOrder(
        widgets.map((each) => update(each === file ? { ...file, fileName: renamed } : each)),
      ),
      otherFiles: otherFiles.map((other) =>
        belonging.includes(other) ? named(other, fileName, renamed) : other,
      ),
    },
    byFormula,
  };
}

/** The package with a copy of the widget and of every file that belongs to it, and the copy's name. */
export function duplicateWidget(
  dashboardPackage: DashboardPackage,
  fileName: string,
): { dashboardPackage: DashboardPackage; fileName: string } {
  const original = fileNamed(dashboardPackage, fileName);
  const copyName = freeWidgetName(dashboardPackage, widgetName(fileName));
  const copy = asNewFile({
    ...original,
    fileName: copyName,
    dashboard: asNewDashboard(
      original.dashboard,
      simHubIdRenewal(dashboardPackage, original.fileName),
    ),
    metadata: original.metadata === null ? null : { ...original.metadata },
    images: original.images === null ? null : original.images.map((image) => ({ ...image })),
  });
  const added = withWidget(dashboardPackage, copy);
  const files = filesBelonging(dashboardPackage.otherFiles, fileName);
  return {
    dashboardPackage: {
      ...added,
      otherFiles: [...added.otherFiles, ...files.map((file) => named(file, fileName, copyName))],
    },
    fileName: copyName,
  };
}

/** The package without the widget and the files that belong to it; items showing it stay as they are. */
export function deleteWidget(
  dashboardPackage: DashboardPackage,
  fileName: string,
): DashboardPackage {
  const file = fileNamed(dashboardPackage, fileName);
  const belonging = filesBelonging(dashboardPackage.otherFiles, fileName);
  return {
    ...dashboardPackage,
    widgets: dashboardPackage.widgets.filter((widget) => widget !== file),
    otherFiles: dashboardPackage.otherFiles.filter((other) => !belonging.includes(other)),
  };
}

/** Where the items are whose widget file a formula gives, in every file. */
export function widgetsByFormula({ main, widgets }: DashboardPackage): string[] {
  const places: string[] = [];
  for (const file of [main, ...widgets]) {
    withShownFiles(file, new Map(), (place) => {
      places.push(place);
    });
  }
  return places;
}

/**
 * `items`, taken from the version `from` of the dashboard, naming their widgets as they are called
 * in the version `to`.
 */
export function withCurrentNames(
  items: readonly Item[],
  from: DashboardPackage,
  to: DashboardPackage,
): readonly Item[] {
  const names = new Map(
    from.widgets.flatMap((file): [string, string][] => {
      const now = fileWithIdentity(to, fileIdentity(file));
      return now === undefined || now.fileName === file.fileName
        ? []
        : [[file.fileName.toLowerCase(), now.fileName]];
    }),
  );
  if (names.size === 0) return items;
  const holder = { fileName: '', dashboard: { Screens: [{ Items: [...items] }] } };
  return withShownFiles(holder, names, () => undefined).dashboard.Screens[0]?.Items ?? [];
}

/**
 * The file with each widget item that names a key of `names` (in lower case) naming its value,
 * those in the JSON of unsupported items too. `byFormula` is told where a formula gives the file.
 */
function withShownFiles<File extends { fileName: string; dashboard: Dashboard }>(
  file: File,
  names: ReadonlyMap<string, string>,
  byFormula: (place: string) => void,
): File {
  return withDashboard(file, (object, place) => {
    const { $type: type, FileName: shown, Bindings: bindings } = object;
    if (typeof type !== 'string' || !type.includes('.WidgetItem,')) return object;
    if (typeof bindings === 'object' && bindings !== null && 'FileName' in bindings) {
      byFormula(place.join(' › '));
    }
    const FileName = typeof shown === 'string' ? names.get(shown.toLowerCase()) : undefined;
    return FileName === undefined || FileName === shown ? object : { ...object, FileName };
  });
}

function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function fileNamed({ widgets }: DashboardPackage, fileName: string): DashboardFile {
  const file = widgets.find((widget) => widget.fileName === fileName);
  if (file === undefined) throw new Error(`There is no widget ${fileName}`);
  return file;
}

function itemsOf({ dashboard }: DashboardFile): Item[] {
  return (dashboard.Screens ?? []).flatMap((screen) => screen.Items ?? []);
}

/** The files named after `fileName`, as Windows compares names. */
function filesBelonging(files: readonly PackageFile[], fileName: string): PackageFile[] {
  const start = `${fileName.toLowerCase()}.`;
  return files.filter(({ path }) => path.toLowerCase().startsWith(start));
}

function named(file: PackageFile, from: string, to: string): PackageFile {
  return { ...file, path: `${to}${file.path.slice(from.length)}` };
}

/** Import's order, so that the dashboard is the same once opened again. */
function inOrder(widgets: DashboardFile[]): DashboardFile[] {
  return widgets.toSorted((a, b) => widgetName(a.fileName).localeCompare(widgetName(b.fileName)));
}

function withWidget(dashboardPackage: DashboardPackage, widget: DashboardFile): DashboardPackage {
  const { main, widgets } = dashboardPackage;
  return {
    ...dashboardPackage,
    main: recognisable(dashboardPackage, main),
    widgets: inOrder([...widgets, widget]),
  };
}

/**
 * Beside other files, import tells the dashboard by its folder's name or its metadata. One that was
 * alone may have neither, and gets the metadata.
 */
function recognisable(
  { folderName, otherFiles }: DashboardPackage,
  main: DashboardFile,
): DashboardFile {
  const sidecar = `${main.fileName}.metadata`;
  if (
    main.fileName === `${folderName}${EXTENSION}` ||
    main.metadata !== null ||
    // One that could not be read is kept there.
    otherFiles.some(({ path }) => path === sidecar)
  ) {
    return main;
  }
  const { BaseWidth = 0, BaseHeight = 0, Metadata } = main.dashboard;
  const size = { width: BaseWidth, height: BaseHeight };
  const metadata = { ...newMetadata(widgetName(main.fileName), size), ...Metadata };
  return { ...main, metadata: withScreenMetadata({ ...main, metadata }).metadata };
}

/** "Dial" gives "Dial 2", then "Dial 3": a name that no file has and no item asks for. */
function freeWidgetName(dashboardPackage: DashboardPackage, name: string): string {
  const { main, widgets } = dashboardPackage;
  const asked = new Set(
    shownWidgets([main, ...widgets].flatMap(itemsOf)).map((shown) => shown.toLowerCase()),
  );
  // Room for the number within the longest name.
  const base = (/^(.*\S) \d+$/.exec(name)?.[1] ?? name).slice(0, 70).trimEnd();
  for (let number = 2; ; number += 1) {
    const free = `${base} ${String(number)}`;
    const fileName = `${free}${EXTENSION}`;
    if (nameTaken(dashboardPackage, free, null) === null && !asked.has(fileName.toLowerCase())) {
      return fileName;
    }
  }
}

/** A copy that is another dashboard, with its own ids; its screens still use each other as layers. */
function asNewDashboard(dashboard: Dashboard, renew: (item: Item) => Item): Dashboard {
  const { Id, Screens, Variables } = dashboard;
  const ids = new Map<string, string>();
  const screens = Screens?.map((screen): Screen => {
    if (screen.ScreenId === undefined) return screen;
    const ScreenId = newGuid();
    if (!ids.has(screen.ScreenId)) ids.set(screen.ScreenId, ScreenId);
    return { ...screen, ScreenId };
  });
  const layer = (id: string | undefined) => (id === undefined ? undefined : ids.get(id));
  return {
    ...dashboard,
    ...(Id === undefined ? {} : { Id: newGuid() }),
    ...(screens === undefined
      ? {}
      : {
          Screens: screens.map((screen) => {
            const below = layer(screen.BackgroundLayerScreenId);
            const above = layer(screen.ForegroundLayerScreenId);
            return asNewScreen({
              ...screen,
              ...(below === undefined ? {} : { BackgroundLayerScreenId: below }),
              ...(above === undefined ? {} : { ForegroundLayerScreenId: above }),
              ...(screen.Items === undefined
                ? {}
                : { Items: screen.Items.map((item) => withNewValues(asNewItem(renew(item)))) }),
            });
          }),
        }),
    ...(Variables?.DashboardVariables === undefined
      ? {}
      : {
          Variables: {
            ...Variables,
            DashboardVariables: Variables.DashboardVariables.map(asNewVariable),
          },
        }),
  };
}

/** The item with other identities for the values its widgets are passed. */
function withNewValues(item: Item): Item {
  if (isContainer(item) && item.props.Childrens !== undefined) {
    return withChildItems(item, childItems(item).map(withNewValues));
  }
  if (item.kind !== 'WidgetItem' || item.props.Variables?.DashboardVariables === undefined) {
    return item;
  }
  const { Variables } = item.props;
  const DashboardVariables = Variables.DashboardVariables?.map(asNewVariable) ?? [];
  return { ...item, props: { ...item.props, Variables: { ...Variables, DashboardVariables } } };
}

export function widgetRenameNotice(name: string, byFormula: readonly string[]): string {
  return `The widget is now called “${name}”. A formula gives the widget file of ${byFormula.join('; ')}. Check that it does not give the old name.`;
}
