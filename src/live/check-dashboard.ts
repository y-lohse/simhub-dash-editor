import { standardInputHint } from '../formula/check-formula';
import { nearestName } from '../formula/reference-search';
import { unknownImageKeys } from '../model/parse-djson';
import { isLibraryImage, namedImage } from '../model/button-item';
import { childItems, childPath, isGroup } from '../model/containers';
import type { Bindings, DashboardFile, DashboardPackage, Item } from '../model/dashboard';
import { fontFamilies } from '../model/edit-fonts';
import { bytesOf } from '../model/edit-images';
import { FORMULA_ERRORS } from '../model/formula-errors';
import {
  boxCorners,
  clipPolygon,
  IDENTITY,
  multiply,
  transformedBounds,
  translation,
  turnAboutCentre,
  type Box,
  type Matrix,
} from '../model/geometry';
import { layoutGroupChildren } from '../model/group-layout';
import { IMAGE_KEY } from '../model/image-refs';
import {
  findDashboardInputs,
  type FormulaLocation,
  type FormulaProblem,
  type InputUse,
} from '../model/input-finder';
import { drawableBrush } from '../model/parse-brush';
import { passedProperty } from '../model/received-values';
import { widgetFileNamed } from '../model/widget-files';
import {
  BORDER_STYLE_TARGETS,
  ITEM_TARGETS,
  MARGIN_STYLE_TARGETS,
  PADDING_STYLE_TARGETS,
  type TargetTable,
} from './bindable-properties';
import { checkedBinding, childBox, writtenBox } from './compute-screen';

// Base desktop families, not optional language packs: https://learn.microsoft.com/en-us/typography/fonts/windows_11_font_list
const windowsFonts = new Set(
  [
    'Arial',
    'Arial Black',
    'Bahnschrift',
    'Calibri',
    'Cambria',
    'Cambria Math',
    'Candara',
    'Cascadia Code',
    'Cascadia Mono',
    'Comic Sans MS',
    'Consolas',
    'Constantia',
    'Corbel',
    'Courier New',
    'Ebrima',
    'Franklin Gothic Medium',
    'Gabriola',
    'Gadugi',
    'Georgia',
    'HoloLens MDL2 Assets',
    'Impact',
    'Ink Free',
    'Javanese Text',
    'Leelawadee UI',
    'Lucida Console',
    'Lucida Sans Unicode',
    'Malgun Gothic',
    'Marlett',
    'Microsoft Himalaya',
    'Microsoft JhengHei',
    'Microsoft New Tai Lue',
    'Microsoft PhagsPa',
    'Microsoft Sans Serif',
    'Microsoft Tai Le',
    'Microsoft YaHei',
    'Microsoft Yi Baiti',
    'MingLiU-ExtB',
    'Mongolian Baiti',
    'MS Gothic',
    'MV Boli',
    'Myanmar Text',
    'Nirmala UI',
    'Palatino Linotype',
    'Segoe Fluent Icons',
    'Segoe MDL2 Assets',
    'Segoe Print',
    'Segoe Script',
    'Segoe UI',
    'Segoe UI Emoji',
    'Segoe UI Historic',
    'Segoe UI Symbol',
    'Segoe UI Variable',
    'SimSun',
    'Sitka',
    'Sylfaen',
    'Symbol',
    'Tahoma',
    'Times New Roman',
    'Trebuchet MS',
    'Verdana',
    'Webdings',
    'Wingdings',
    'Yu Gothic',
  ].map((name) => name.toLowerCase()),
);

const priority = { error: 0, warning: 1, note: 2 };
type Severity = keyof typeof priority;
interface Place {
  file: string;
  screen: string | null;
  screenIndex: number | null;
  path: string | null;
  name: string | null;
}
export interface Finding extends Place {
  severity: Severity;
  setting: string | null;
  message: string;
}

function placeOf({ file, screen, items, place }: FormulaLocation): Place & { setting: string } {
  return {
    file,
    screen: screen?.name ?? null,
    screenIndex: screen?.index ?? null,
    path: items.length ? items.map((step) => step.index).join('.') : null,
    name: items.at(-1)?.name ?? null,
    setting: 'property' in place ? place.property : passedProperty(place.name),
  };
}

/** One note for each input the editor does not know, at its first use. */
function inputFindings({ name, uses }: InputUse): Finding[] {
  const hint = standardInputHint(name);
  const [first] = uses;
  if (hint === undefined || first === undefined) return [];
  const count = uses.length > 1 ? ` Read in ${String(uses.length)} places.` : '';
  return [{ ...placeOf(first.location), severity: 'note', message: hint + count }];
}

function formulaFinding({ kind, location, message, position }: FormulaProblem): Finding {
  return {
    ...placeOf(location),
    severity: FORMULA_ERRORS.has(kind)
      ? 'error'
      : kind === 'unused widget variable'
        ? 'note'
        : 'warning',
    message: position === null ? message : `${message} (at ${String(position + 1)})`,
  };
}

export function findingLine({
  severity,
  file,
  screen,
  screenIndex,
  path,
  name,
  setting,
  message,
}: Finding): string {
  const label = screenIndex === null ? null : `${String(screenIndex)} ${screen ?? ''}`.trim();
  const place = [file, label, path, name, setting].filter(Boolean).join(' › ');
  return `${severity}: ${place}: ${message}`;
}

export function checkDashboard(
  pkg: DashboardPackage,
  warnings: readonly string[],
): { data: Finding[]; text: string } {
  const { problems, inputs } = findDashboardInputs(pkg);
  const data = [...problems.map(formulaFinding), ...inputs.flatMap(inputFindings)];
  for (const message of warnings) {
    data.push({
      severity: 'warning',
      file: pkg.folderName,
      screen: null,
      screenIndex: null,
      path: null,
      name: null,
      setting: null,
      message,
    });
  }
  const fonts = new Set(
    fontFamilies(pkg.fonts)
      .filter((font) => font.readable)
      .map((font) => font.name.toLowerCase()),
  );
  for (const file of [pkg.main, ...pkg.widgets]) checkFile(file, pkg.widgets, fonts, data);
  data.sort((a, b) => priority[a.severity] - priority[b.severity]);
  return { data, text: data.length ? data.map(findingLine).join('\n') : 'No findings.' };
}

type Report = (severity: Severity, setting: string | null, message: string) => void;

function checkFile(
  file: DashboardFile,
  widgets: DashboardFile[],
  fonts: Set<string>,
  data: Finding[],
) {
  const { BaseWidth, BaseHeight, Screens, Images } = file.dashboard;
  const bounds =
    BaseWidth && BaseHeight ? { left: 0, top: 0, width: BaseWidth, height: BaseHeight } : null;
  const images = new Set(
    (Images ?? [])
      .filter((image) => image.Extension !== undefined && bytesOf(file, image) !== null)
      .map((image) => image.Name),
  );
  function picture(key: string, value: string | undefined, report: Report) {
    const name = namedImage(value);
    if (!name) return;
    if (isLibraryImage(name))
      report('note', key, `The editor cannot show SimHub library image "${name}".`);
    else if (!images.has(name)) report('warning', key, `Missing picture "${name}".`);
  }
  for (const [screenIndex, screen] of (Screens ?? []).entries()) {
    const here = { file: file.fileName, screen: screen.Name ?? null, screenIndex };
    const at =
      (path: string | null, name: string | null): Report =>
      (severity, setting, message) => {
        data.push({ ...here, path, name, severity, setting, message });
      };
    picture('Background', screen.Background, at(null, null));
    function visit(item: Item, path: string, parent: Matrix, box: Box | null) {
      const raw = item.props['Name'];
      const name = typeof raw === 'string' ? raw : null;
      const report = at(path, name);
      for (const [key, value] of Object.entries(item.props)) {
        if (IMAGE_KEY.test(key) && typeof value === 'string') {
          picture(key, value, report);
          if (item.kind === 'ArcGaugeItem' && namedImage(value))
            report('warning', key, 'The editor does not draw images on arc gauges.');
        }
      }
      checkItem(item, widgets, fonts, report);
      let contents = parent;
      let placed: (Box | null)[] = [];
      if (box && item.kind !== 'Layer') {
        const transform =
          item.kind === 'Opaque'
            ? parent
            : multiply(
                parent,
                turnAboutCentre(box, {
                  rotation: item.props.Rotation ?? 0,
                  skewX: item.props.SkewAngleX ?? 0,
                  skewY: item.props.SkewAngleY ?? 0,
                }),
              );
        if (bounds) checkBounds(box, transform, bounds, report);
        if (isGroup(item)) {
          contents = multiply(transform, translation(box.left, box.top));
          const problems: string[] = [];
          placed = layoutGroupChildren(
            item.props,
            box,
            childItems(item).map(childBox),
            name ?? path,
            problems,
          );
          for (const problem of problems) report('warning', 'ChildsPositioning', problem);
        }
      }
      for (const [i, child] of childItems(item).entries()) {
        visit(child, childPath(path, i), contents, placed[i] ?? writtenBox(child));
      }
    }
    for (const [i, item] of (screen.Items ?? []).entries()) {
      visit(item, String(i), IDENTITY, writtenBox(item));
    }
  }
}

function checkBounds(box: Box, transform: Matrix, bounds: Box, report: Report) {
  const { left, top, width, height } = transformedBounds(box, transform);
  const right = left + width;
  const bottom = top + height;
  if (left >= 0 && top >= 0 && right <= bounds.width && bottom <= bounds.height) return;
  const outside =
    left >= bounds.width ||
    top >= bounds.height ||
    right <= 0 ||
    bottom <= 0 ||
    clipPolygon(boxCorners(box, transform), bounds).length === 0;
  report(
    'note',
    'Left/Top/Width/Height',
    `Item is ${outside ? 'wholly' : 'partly'} outside the screen.`,
  );
}

function checkItem(item: Item, widgets: DashboardFile[], fonts: Set<string>, report: Report) {
  if (item.kind === 'Opaque') {
    const type = item.props['$type'];
    report(
      'warning',
      '$type',
      `Unsupported item type: ${typeof type === 'string' ? type : '(missing)'}.`,
    );
    return;
  }
  function bindings(values: Bindings | undefined, targets: TargetTable, prefix: string) {
    for (const [key, binding] of Object.entries(values ?? {})) {
      const result = checkedBinding(binding, key, targets);
      if ('reason' in result) {
        if (
          binding.kind !== 'Opaque' &&
          binding.props.Formula?.Interpreter === 1 &&
          binding.props.Formula.Expression?.trim()
        )
          continue;
        const near = targets.has(key) ? undefined : nearestName(key, [...targets.keys()]);
        report(
          'warning',
          prefix + key,
          near ? `${result.reason}. Did you mean ${prefix}${near}?` : result.reason,
        );
      } else if (result.binding.props.Formula?.Expression === undefined)
        report('warning', prefix + key, 'The binding has no formula.');
    }
  }
  bindings(item.props.Bindings, ITEM_TARGETS[item.kind], '');
  if (item.kind !== 'Layer')
    bindings(item.props.BorderStyle?.Bindings, BORDER_STYLE_TARGETS, 'BorderStyle.');
  if (isGroup(item)) {
    bindings(item.props.GroupPadding?.Bindings, PADDING_STYLE_TARGETS, 'GroupPadding.');
    bindings(item.props.ChildsMargin?.Bindings, MARGIN_STYLE_TARGETS, 'ChildsMargin.');
  }
  if ((item.kind === 'Layer' || item.kind === 'GroupItem') && (item.props.BlurRadius ?? 0) > 0)
    report('warning', 'BlurRadius', 'The editor does not draw this blur.');
  if (item.kind === 'Layer' && item.props.Rotation)
    report('warning', 'Rotation', 'SimHub ignores rotation on layers.');
  if (item.kind === 'LinearGaugeItem' && item.props.AutoSize)
    report('warning', 'AutoSize', 'The editor does not support AutoSize on linear gauges.');
  if (item.kind === 'ImageItem') {
    for (const key of unknownImageKeys(item.props))
      report('warning', key, 'The editor does not draw this image effect.');
  }
  if (item.kind === 'GradientItem') {
    const brush = drawableBrush(item.props.Color);
    if ('error' in brush) report('warning', 'Color', brush.error);
  }
  if (item.kind === 'TextItem') {
    bindings(item.props.TextPadding?.Bindings, PADDING_STYLE_TARGETS, 'TextPadding.');
    const font = item.props.Font;
    if (!font) report('warning', 'Font', 'No font specified.');
    else if (!fonts.has(font.toLowerCase())) {
      if (windowsFonts.has(font.toLowerCase()))
        report('note', 'Font', `Windows font "${font}" is not bundled with the dashboard.`);
      else report('warning', 'Font', `Missing font "${font}" in the dashboard.`);
    }
  }
  if (item.kind === 'WidgetItem') {
    const { FileName, InitialScreenIndex } = item.props;
    const widget = widgetFileNamed(widgets, FileName);
    if (!widget) report('warning', 'FileName', `Missing widget "${FileName ?? ''}".`);
    else if (InitialScreenIndex === undefined || !widget.dashboard.Screens?.[InitialScreenIndex])
      report('warning', 'InitialScreenIndex', `No such screen in ${widget.fileName}.`);
  }
}
