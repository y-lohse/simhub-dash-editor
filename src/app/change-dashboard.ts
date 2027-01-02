import {
  fields,
  indexIn,
  unexpected,
  type Fields,
  type Edited,
  type Refusal,
} from '../model/change-data';
import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { renameScreen } from '../model/edit-dashboard';
import { changeFonts } from '../model/edit-fonts';
import { addImages, listImages, renameImage, withNeededImages } from '../model/edit-images';
import {
  addScreen,
  deleteScreen,
  formulaNotice,
  moveScreen,
  screenCopy,
  type ScreensChanged,
} from '../model/edit-screens';
import { renameWidget, widgetNameProblem, widgetRenameNotice } from '../model/edit-widgets';
import { readableFont } from '../model/font-info';
import { renameImageLiterals } from '../model/image-refs';
import {
  dashboardNameProblem,
  DASHBOARD_SIZE_RULE,
  newDashboard,
  parseDashboardSize,
} from '../model/new-dashboard';
import { readPicture } from '../model/read-picture';
import { screenIndices } from '../model/show-dashboard';
import { changeItems } from './change-items';
import { changeVariable } from './change-variable';
import { NOTHING_KEPT, type LoadedDashboard } from './editor-file';
import { copyGuides, NO_GUIDES, type Guides } from './guides';

export interface ChangeOptions {
  readonly allowErrors?: boolean;
  readonly resources?: ReadonlyMap<string, Uint8Array>;
}

type Result = LoadedDashboard | Refusal;
type EditResult = (Edited & { guides?: Guides }) | Refusal;
const file = ['widget'];
const screen = [...file, 'screen'];
const item = [...screen, 'item'];
const selection = [...screen, 'items'];
const variable = [...file, 'variable'];
const keys: ReadonlyMap<string, readonly string[]> = new Map([
  ['create', ['name', 'width', 'height']],
  ['addScreen', [...file, 'name']],
  ['renameScreen', [...screen, 'name']],
  ['duplicateScreen', [...screen, 'name']],
  ['deleteScreen', screen],
  ['moveScreen', [...screen, 'to']],
  ['renameWidget', ['widget', 'name']],
  ['addItem', [...screen, 'kind', 'name', 'container', 'left', 'top', 'width', 'height']],
  ['set', [...item, 'setting', 'value', 'formula', 'format', 'scale']],
  ['move', [...item, 'left', 'top']],
  ['renameItem', [...item, 'name']],
  ['duplicateItems', selection],
  ['deleteItems', selection],
  ['order', [...selection, 'order']],
  ['group', [...selection, 'kind', 'name']],
  ['ungroup', selection],
  ['align', [...selection, 'alignment']],
  ['distribute', [...selection, 'direction']],
  ['addVariable', [...file, 'name', 'formula', 'flags']],
  ['changeVariable', [...variable, 'name', 'formula', 'flags']],
  ['moveVariable', [...variable, 'to']],
  ['deleteVariable', variable],
  ['addFont', ['file']],
  ['addPicture', [...file, 'file', 'name']],
  ['renamePicture', [...file, 'picture', 'name']],
]);

/** A null dashboard accepts only create. Resources are supplied by the caller, never read here. */
export function changeDashboard(
  current: LoadedDashboard | null,
  change: unknown,
  options: ChangeOptions = {},
): Result {
  if (!fields(change) || typeof change.op !== 'string')
    return { error: 'Expected a change object with an op.' };
  const allowed = keys.get(change.op);
  if (!allowed)
    return { error: `Unknown change "${change.op}". Expected: ${[...keys.keys()].join(', ')}.` };
  const problem = unexpected(change, ['op', ...allowed]);
  if (problem) return problem;
  if (change.name !== undefined && typeof change.name !== 'string')
    return { error: 'Expected name to be a string.' };
  if (change.op === 'create')
    return current === null
      ? create(change)
      : { error: 'Cannot create over an existing dashboard.' };
  if (!current) return { error: 'Create a dashboard first.' };
  const pkg = current.dashboardPackage;
  const target =
    change.widget === undefined
      ? pkg.main
      : pkg.widgets.find((each) => each.fileName === change.widget);
  if (!target)
    return {
      error: `No widget ${JSON.stringify(change.widget)}. Use a file name including .djson.`,
    };
  const result = edit(current, target, change, options);
  if ('error' in result) return result;
  return {
    ...current,
    dashboardPackage: withNeededImages(pkg, result.dashboardPackage),
    guides: result.guides ?? current.guides,
    warnings: [...current.warnings, ...(result.warnings ?? [])],
  };
}

/** Stops on the first refusal, without exposing a partially changed dashboard. */
export function applyChanges(
  current: LoadedDashboard | null,
  changes: unknown,
  options: ChangeOptions = {},
): Result {
  if (!Array.isArray(changes) || !changes.length)
    return { error: 'Expected a non-empty array of changes.' };
  let next = current;
  for (const [index, change] of changes.entries()) {
    const result = changeDashboard(next, change, options);
    if ('error' in result) return { error: `Change ${String(index + 1)}: ${result.error}` };
    next = result;
  }
  return next ?? { error: 'Create a dashboard first.' };
}

function create({ name, width, height }: Fields): Result {
  if (typeof name !== 'string') return { error: 'Give the new dashboard a name.' };
  const error = dashboardNameProblem(name);
  if (error) return { error };
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    parseDashboardSize(String(width)) === null ||
    parseDashboardSize(String(height)) === null
  )
    return { error: `Width and height: ${DASHBOARD_SIZE_RULE}.` };
  return {
    dashboardPackage: newDashboard({
      name,
      width,
      height,
      dashboardId: crypto.randomUUID(),
      screenId: crypto.randomUUID(),
    }),
    guides: NO_GUIDES,
    keptData: NOTHING_KEPT,
    warnings: [],
  };
}

function edit(
  { dashboardPackage: pkg, guides }: LoadedDashboard,
  target: DashboardFile,
  data: Fields,
  options: ChangeOptions,
): EditResult {
  const { op, name, screen, to } = data;
  const { fileName, dashboard } = target;
  const allowErrors = options.allowErrors === true;
  switch (op) {
    case 'renameWidget': {
      if (target === pkg.main || typeof name !== 'string')
        return { error: 'Give a widget file and a new name.' };
      const error = widgetNameProblem(pkg, name, fileName);
      if (error) return { error };
      const { dashboardPackage, byFormula } = renameWidget(pkg, fileName, name);
      return {
        dashboardPackage,
        warnings: byFormula.length ? [widgetRenameNotice(name, byFormula)] : [],
      };
    }
    case 'addFont':
    case 'addPicture':
    case 'renamePicture':
      return resource(pkg, fileName, data, options);
    case 'addVariable':
    case 'changeVariable':
    case 'deleteVariable':
    case 'moveVariable':
      return changeVariable(pkg, target, data, allowErrors);
    case 'addScreen':
      return changedScreen(addScreen(pkg, fileName, crypto.randomUUID()), fileName, name);
  }
  const screens = dashboard.Screens ?? [];
  const wanted = screen === undefined ? 0 : screen;
  const matches =
    typeof wanted === 'string'
      ? screenIndices(screens, wanted)
      : indexIn(wanted, screens)
        ? [wanted]
        : 'Expected a screen name or valid zero-based index.';
  if (typeof matches === 'string') return { error: matches };
  const [index] = matches;
  if (index === undefined || matches.length !== 1)
    return {
      error: `Ambiguous screen ${JSON.stringify(wanted)}. Use an index: ${matches.join(', ')}.`,
    };
  switch (op) {
    case 'renameScreen':
      return typeof name === 'string'
        ? { dashboardPackage: renameScreen(pkg, fileName, index, name) }
        : { error: 'Expected a screen name.' };
    case 'duplicateScreen': {
      const { change, pair } = screenCopy(pkg, fileName, index, crypto.randomUUID());
      return { ...changedScreen(change, fileName, name), guides: copyGuides([pair])(guides) };
    }
    case 'deleteScreen':
      return screens.length === 1
        ? { error: 'The last screen of a file cannot be deleted.' }
        : changedScreen(deleteScreen(pkg, fileName, index), fileName);
    case 'moveScreen':
      return indexIn(to, screens)
        ? changedScreen(moveScreen(pkg, fileName, index, to), fileName)
        : { error: 'Expected a valid destination screen index (to).' };
    default:
      return changeItems(pkg, target, index, data, allowErrors);
  }
}

function changedScreen(change: ScreensChanged, fileName: string, name?: unknown): Edited {
  const notice = formulaNotice(change);
  return {
    dashboardPackage:
      typeof name === 'string'
        ? renameScreen(change.dashboardPackage, fileName, change.screenIndex, name)
        : change.dashboardPackage,
    warnings: notice ? [notice] : [],
  };
}

function resource(
  pkg: DashboardPackage,
  fileName: string,
  data: Fields,
  { resources }: ChangeOptions,
): Edited | Refusal {
  const { op, file, name, picture } = data;
  if (op === 'renamePicture') {
    if (typeof name !== 'string' || !name.trim() || typeof picture !== 'string')
      return { error: 'Give a picture and a new name.' };
    const matches = listImages(pkg).filter(
      (image) =>
        image.name === picture && (data.widget === undefined || image.files.includes(fileName)),
    );
    const [image] = matches;
    if (!image) return { error: `No picture "${picture}".` };
    if (matches.length > 1)
      return { error: `Ambiguous picture "${picture}". Choose a widget file.` };
    const renamed = renameImage(pkg, image, name);
    if (renamed.name === picture) return renamed;
    return renameImageLiterals(
      renamed.dashboardPackage,
      picture,
      renamed.name,
      image.ambiguous ? image.files : null,
    );
  }
  if (typeof file !== 'string' || !file.trim()) return { error: 'Expected a resource file.' };
  const bytes = resources?.get(file);
  if (!bytes) return { error: `Missing resource file "${file}".` };
  if (op === 'addFont')
    return readableFont(bytes)
      ? {
          dashboardPackage: changeFonts(pkg, {
            remove: [],
            add: [{ path: file, bytes }],
            licence: null,
          }),
        }
      : { error: `"${file}" is not a readable TrueType font.` };
  const read = readPicture(typeof name === 'string' ? name : file.replace(/^.*[\\/]/, ''), bytes);
  if ('error' in read) return read;
  const added = addImages(pkg, fileName, [read.picture]);
  return { dashboardPackage: added.dashboardPackage, warnings: read.warning ? [read.warning] : [] };
}
