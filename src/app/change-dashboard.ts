import {
  fields,
  indexIn,
  unexpected,
  type Fields,
  type Edited,
  type Refusal,
} from '../model/change-data';
import type { DashboardFile } from '../model/dashboard';
import { EDITOR_FILE } from '../model/dashboard-files';
import { renameScreen } from '../model/edit-dashboard';
import { withNeededImages } from '../model/edit-images';
import {
  addScreen,
  deleteScreen,
  formulaNotice,
  moveScreen,
  screenCopy,
  type ScreensChanged,
} from '../model/edit-screens';
import { dashboardNameProblem, newDashboard } from '../model/new-dashboard';
import { locateScreen } from '../model/show-dashboard';
import { changeGuides } from './change-guides';
import { changeItems } from './change-items';
import { changeResource } from './change-resource';
import { changeFileSetting, changeScreenSetting } from './change-screen-setting';
import { changeVariable } from './change-variable';
import { changeWidget, newSize, type EditedFile } from './change-widget';
import { NOTHING_KEPT, type LoadedDashboard } from './editor-file';
import { copyGuides, NO_GUIDES } from './guides';
import { SCREEN_NAME_RULE } from './screen-setting-table';

export interface ChangeOptions {
  readonly allowErrors?: boolean;
  readonly resources?: ReadonlyMap<string, Uint8Array>;
}

const SCREEN_NAMING: readonly unknown[] = ['addScreen', 'renameScreen', 'duplicateScreen'];

type Result = LoadedDashboard | Refusal;
type EditResult = EditedFile | Refusal;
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
  ['setScreen', [...screen, 'setting', 'value', 'formula']],
  ['setFile', [...file, 'setting', 'value']],
  ['addWidget', ['name', 'width', 'height']],
  ['renameWidget', ['widget', 'name']],
  ['duplicateWidget', ['widget', 'name']],
  ['deleteWidget', ['widget']],
  ['itemsToWidget', [...selection, 'name']],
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
  ['resize', [...selection, 'width', 'height', 'handle', 'keepRatio', 'fromCentre']],
  ['moveItems', [...selection, 'toWidget', 'toScreen', 'container', 'to']],
  ['copyItems', [...selection, 'toWidget', 'toScreen', 'container']],
  ['lock', selection],
  ['unlock', selection],
  ['addGuides', [...screen, 'x', 'y']],
  ['deleteGuides', [...screen, 'x', 'y']],
  [
    'gridGuides',
    [
      ...screen,
      'columns',
      'rows',
      'columnGap',
      'rowGap',
      'left',
      'right',
      'top',
      'bottom',
      'replace',
    ],
  ],
  ['addVariable', [...file, 'name', 'formula', 'flags']],
  ['changeVariable', [...variable, 'name', 'formula', 'flags']],
  ['moveVariable', [...variable, 'to']],
  ['deleteVariable', variable],
  ['addFont', ['file', 'licence']],
  ['deleteFont', ['font']],
  ['addPicture', [...file, 'file', 'name']],
  ['renamePicture', [...file, 'picture', 'name']],
  ['replacePicture', [...file, 'picture', 'file']],
  ['deletePicture', [...file, 'picture']],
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
  const size = newSize(width, height);
  if (typeof name !== 'string') return { error: 'Give the new dashboard a name.' };
  const error = dashboardNameProblem(name);
  if (error) return { error };
  if ('error' in size) return size;
  return {
    dashboardPackage: newDashboard({
      name,
      ...size,
      dashboardId: crypto.randomUUID(),
      screenId: crypto.randomUUID(),
    }),
    guides: NO_GUIDES,
    keptData: NOTHING_KEPT,
    warnings: [],
  };
}

function edit(
  { dashboardPackage: pkg, guides, keptData }: LoadedDashboard,
  target: DashboardFile,
  data: Fields,
  options: ChangeOptions,
): EditResult {
  const { op, name, screen, to } = data;
  const { fileName, dashboard } = target;
  if (SCREEN_NAMING.includes(op) && typeof name === 'string' && name.trim() === '')
    return { error: SCREEN_NAME_RULE };
  const allowErrors = options.allowErrors === true;
  switch (op) {
    case 'setFile':
      return changeFileSetting(pkg, target, data);
    case 'addWidget':
    case 'renameWidget':
    case 'duplicateWidget':
    case 'deleteWidget':
      return changeWidget(pkg, target, data, guides);
    case 'addFont':
    case 'addPicture':
    case 'renamePicture':
    case 'replacePicture':
    case 'deletePicture':
    case 'deleteFont':
      return changeResource(pkg, fileName, data, options.resources ?? new Map());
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
  const index = locateScreen(screens, wanted);
  if (typeof index !== 'number') return index;
  switch (op) {
    case 'setScreen':
      return changeScreenSetting(pkg, target, index, data, allowErrors);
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
    case 'addGuides':
    case 'deleteGuides':
    case 'gridGuides': {
      if (keptData === null)
        return {
          error: `${EDITOR_FILE} cannot be read, so guides cannot be saved. See simdash check.`,
        };
      const changed = changeGuides(target, index, guides, data);
      return 'error' in changed ? changed : { dashboardPackage: pkg, ...changed };
    }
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
