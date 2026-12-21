// How SimHub applies bindings in one frame: docs/format/simhub-item-model.md, "Bindings".
import { toDouble } from '../formula/conversions';
import { evaluateFormula } from '../formula/evaluate-formula';
import type { FormulaContext } from '../formula/formula-context';
import type { LeaderboardCar } from '../formula/leaderboard-field';
import { parseFormula } from '../formula/parse-formula';
import type { FormulaValue } from '../formula/values';
import type {
  Binding,
  Bindings,
  DashboardFile,
  DrawableItemProps,
  GroupItem,
  Item,
  JsonValue,
  Screen,
} from '../model/dashboard';
import { effective, GROUP_ITEM_DEFAULTS } from '../model/defaults';
import type { Box } from '../model/geometry';
import { layoutGroupChildren } from '../model/group-layout';
import {
  BORDER_STYLE_TARGETS,
  ITEM_TARGETS,
  MARGIN_STYLE_TARGETS,
  PADDING_STYLE_TARGETS,
  type TargetTable,
} from './bindable-properties';
import { convertResult, sampleGradient, type Conversion, type LiveValue } from './convert-result';
import { bindingState, type LiveState } from './live-state';

export interface TestValues {
  /** Input values by normalised name, e.g. `DataCorePlugin.GameData.Rpms`. */
  readonly inputs: ReadonlyMap<string, FormulaValue>;
  /** The field of cars, in leaderboard row order. */
  readonly field: readonly LeaderboardCar[];
  /** Results of hardware and system calls, keyed by `hardwareCallKey`. */
  readonly hardware: ReadonlyMap<string, FormulaValue>;
}

export interface FrameTime {
  /** Milliseconds on any origin that only moves forward. */
  readonly nowMs: number;
  /** Samples in [0, 1), for `rand`. */
  readonly random: () => number;
}

/** A binding the editor could not apply, or warns about, for the editor's problem list. */
export interface BindingProblem {
  readonly file: string;
  readonly screen: string;
  readonly item: string;
  /** The bound property, with its sub-object when there is one (`BorderStyle.BorderColor`). */
  readonly property: string;
  readonly reason: string;
}

export interface LiveScreen {
  /** A copy of the screen with every computed value in place; unchanged objects are shared. */
  readonly screen: Screen;
  /** Each problem once. */
  readonly problems: BindingProblem[];
}

interface Frame {
  readonly file: DashboardFile;
  readonly screenLabel: string;
  readonly keyPrefix: string;
  readonly context: Omit<FormulaContext, 'time'>;
  readonly time: FrameTime;
  readonly state: LiveState;
  readonly problems: Map<string, BindingProblem>;
}

/** Where a binding sits, for its problems and its state key. */
interface Site {
  readonly frame: Frame;
  readonly path: string;
  readonly item: string;
  /** `BorderStyle.` etc. for a sub-object, empty for the item itself. */
  readonly prefix: string;
}

const WALL_CLOCK = 'DataCorePlugin.CurrentDateTime';

/**
 * Computes every binding of `screen` (one of `file`'s screens) for one frame. `state` carries what
 * SimHub keeps between frames and is updated; the model is never changed.
 */
export function computeScreen(
  file: DashboardFile,
  screen: Screen,
  testValues: TestValues,
  time: FrameTime,
  state: LiveState,
): LiveScreen {
  const index = file.dashboard.Screens?.indexOf(screen) ?? -1;
  if (index < 0) throw new Error(`The screen is not one of ${file.fileName}'s screens`);
  const frame: Frame = {
    file,
    screenLabel: screen.Name ?? `screen ${String(index + 1)}`,
    keyPrefix: `${file.fileName}/${String(index)}`,
    context: formulaContext(file, screen, testValues, state),
    time,
    state,
    problems: new Map(),
  };
  const items = screen.Items;
  const computed = items?.map((item, i) => computeItem(item, String(i), frame));
  return {
    screen:
      items === undefined || sameList(items, computed) ? screen : { ...screen, Items: computed },
    problems: [...frame.problems.values()],
  };
}

function formulaContext(
  file: DashboardFile,
  screen: Screen,
  { inputs, field, hardware }: TestValues,
  state: LiveState,
): Omit<FormulaContext, 'time'> {
  const wallClock = inputs.get(WALL_CLOCK);
  const name = screen.Name ?? null;
  return {
    lookup: (input) => inputs.get(input),
    referenceDate:
      typeof wallClock === 'object' && wallClock?.kind === 'date' ? wallClock.ticks : undefined,
    dashboard: {
      activeScreenName: name,
      rootDashboardScreenName: name,
      width: file.dashboard.BaseWidth,
      height: file.dashboard.BaseHeight,
      minimumShownRpm: numberInput(inputs, 'DataCorePlugin.GameData.CarSettings_MinimumShownRPM'),
      maxRpm: numberInput(inputs, 'DataCorePlugin.GameData.CarSettings_MaxRPM'),
      storedValues: state.storedValues,
    },
    hardwareValues: hardware,
    field,
  };
}

function numberInput(inputs: TestValues['inputs'], name: string): number | undefined {
  const value = inputs.get(name);
  const number = value === undefined || value === null ? undefined : toDouble(value);
  return number !== undefined && Number.isFinite(number) ? number : undefined;
}

function computeItem(item: Item, path: string, frame: Frame): Item {
  if (item.kind === 'Opaque') {
    const bindings = item.props['Bindings'];
    if (isObject(bindings) && Object.keys(bindings).length > 0) {
      report(
        { frame, path, item: opaqueLabel(item.props), prefix: '' },
        'Bindings',
        'the editor does not know this item type, so its bindings are not computed',
      );
    }
    return item;
  }
  const site: Site = { frame, path, item: itemLabel(item.kind, item.props.Name), prefix: '' };
  const targets = ITEM_TARGETS[item.kind];
  const bindings = item.props.Bindings ?? {};
  const first = item.kind === 'Layer' ? ['Visible', 'Repetitions'] : ['Visible'];
  const values = new Map<string, LiveValue>();
  for (const property of first) {
    const binding = bindings[property];
    if (binding !== undefined) applyBinding(binding, property, targets, site, values);
  }
  if ((values.get('Visible') ?? item.props.Visible) === false) {
    return withProps(item, withValues(item.props, values));
  }
  for (const [property, binding] of Object.entries(bindings)) {
    if (!first.includes(property)) applyBinding(binding, property, targets, site, values);
  }

  switch (item.kind) {
    case 'Layer': {
      const props = withValues(item.props, values);
      const children = props.Childrens;
      const computed = children?.map((child, i) =>
        computeItem(child, `${path}.${String(i)}`, frame),
      );
      return withProps(
        item,
        children === undefined || sameList(children, computed)
          ? props
          : { ...props, Childrens: computed },
      );
    }
    case 'GroupItem':
      return withProps(item, computeGroup(item.props, values, site));
    case 'TextItem': {
      const props = withBorderStyle(withValues(item.props, values), site);
      const TextPadding = computeSubObject(
        props.TextPadding,
        'TextPadding',
        PADDING_STYLE_TARGETS,
        site,
      );
      return withProps(item, TextPadding === props.TextPadding ? props : { ...props, TextPadding });
    }
    case 'RectangleItem':
    case 'EllipseItem':
    case 'ImageItem':
    case 'GradientItem':
    case 'LinearGaugeItem':
    case 'WidgetItem':
      return withProps(item, withBorderStyle(withValues(item.props, values), site));
    default:
      // Fails to compile when the model gains a kind this switch does not compute.
      item satisfies never;
      return item;
  }
}

function computeGroup(
  group: GroupItem['props'],
  values: Map<string, LiveValue>,
  site: Site,
): GroupItem['props'] {
  let props = withBorderStyle(withValues(group, values), site);
  const GroupPadding = computeSubObject(
    props.GroupPadding,
    'GroupPadding',
    PADDING_STYLE_TARGETS,
    site,
  );
  const ChildsMargin = computeSubObject(
    props.ChildsMargin,
    'ChildsMargin',
    MARGIN_STYLE_TARGETS,
    site,
  );
  if (GroupPadding !== props.GroupPadding || ChildsMargin !== props.ChildsMargin) {
    props = { ...props, GroupPadding, ChildsMargin };
  }
  const children = props.Childrens;
  if (children === undefined) return props;
  const computed = layOut(
    props,
    children.map((child, i) => computeItem(child, `${site.path}.${String(i)}`, site.frame)),
  );
  return sameList(children, computed) ? props : { ...props, Childrens: computed };
}

/** The group's layout, applied to the computed children as SimHub's model applies it. */
function layOut(group: GroupItem['props'], children: Item[]): Item[] {
  const { Width, Height } = group;
  if (effective(group, GROUP_ITEM_DEFAULTS, 'ChildsPositioning') === 0) return children;
  if (Width === undefined || Height === undefined) return children;
  const boxes = children.map(childBox);
  // The renderer reports layout problems when it draws the group.
  const placed = layoutGroupChildren(group, { width: Width, height: Height }, boxes, '', []);
  return children.map((child, i) => {
    const box = placed[i];
    const own = boxes[i];
    if (box == null || own == null || sameBox(box, own)) return child;
    return moved(child, { Left: box.left, Top: box.top, Width: box.width, Height: box.height });
  });
}

function moved<I extends Item>(
  child: I,
  position: Record<'Left' | 'Top' | 'Width' | 'Height', number>,
): I {
  return { ...child, props: { ...child.props, ...position } };
}

function withProps<I extends Exclude<Item, { kind: 'Opaque' }>>(item: I, props: I['props']): I {
  return props === item.props ? item : { ...item, props };
}

function childBox(child: Item): Box | null {
  if (child.kind === 'Layer') return null;
  const props = child.kind === 'Opaque' ? opaqueBoxKeys(child.props) : child.props;
  const { Visible, Left, Top, Width, Height } = props;
  if (Visible === false) return null;
  return Left === undefined || Top === undefined || Width === undefined || Height === undefined
    ? null
    : { left: Left, top: Top, width: Width, height: Height };
}

/** The keys a layout reads, from an opaque item's raw JSON when they have the declared type. */
function opaqueBoxKeys(
  raw: Record<string, JsonValue>,
): Pick<DrawableItemProps<string>, 'Visible' | 'Left' | 'Top' | 'Width' | 'Height'> {
  const number = (key: string) => {
    const value = raw[key];
    return typeof value === 'number' ? value : undefined;
  };
  const visible = raw['Visible'];
  return {
    Visible: typeof visible === 'boolean' ? visible : undefined,
    Left: number('Left'),
    Top: number('Top'),
    Width: number('Width'),
    Height: number('Height'),
  };
}

function withBorderStyle<P extends DrawableItemProps<string>>(props: P, site: Site): P {
  const BorderStyle = computeSubObject(
    props.BorderStyle,
    'BorderStyle',
    BORDER_STYLE_TARGETS,
    site,
  );
  return BorderStyle === props.BorderStyle ? props : { ...props, BorderStyle };
}

function computeSubObject<O extends { Bindings?: Bindings }>(
  object: O | undefined,
  name: string,
  targets: TargetTable,
  site: Site,
): O | undefined {
  if (object?.Bindings === undefined) return object;
  const values = new Map<string, LiveValue>();
  const sub = { ...site, prefix: `${name}.` };
  for (const [property, binding] of Object.entries(object.Bindings)) {
    applyBinding(binding, property, targets, sub, values);
  }
  return withValues(object, values);
}

function withValues<P extends object>(props: P, values: ReadonlyMap<string, LiveValue>): P {
  return values.size === 0 ? props : Object.assign({ ...props }, Object.fromEntries(values));
}

/** Computes one binding into `values`; leaves `values` alone when SimHub would not set it. */
function applyBinding(
  binding: Binding,
  property: string,
  targets: TargetTable,
  site: Site,
  values: Map<string, LiveValue>,
): void {
  if (binding.kind === 'Opaque') {
    const mode = binding.props['Mode'];
    report(site, property, `binding Mode ${JSON.stringify(mode ?? null)} is not one SimHub knows`);
    return;
  }
  const type = targets.get(property);
  if (type === undefined) {
    report(site, property, 'the item has no such property, so SimHub ignores this binding');
    return;
  }
  if (type === 'unbindable') {
    report(
      site,
      property,
      'SimHub cannot bind this property (not text, number, true/false, colour or brush), so it ignores this binding',
    );
    return;
  }
  const { Formula } = binding.props;
  const interpreter = Formula?.Interpreter ?? 0;
  if (interpreter === 1) {
    report(site, property, 'JavaScript formulas are not supported; the written value is kept');
    return;
  }
  if (interpreter !== 0) {
    report(
      site,
      property,
      `formula Interpreter ${String(interpreter)} is unknown; the written value is kept`,
    );
    return;
  }
  if (binding.kind === 'ColorGradient' && type !== 'Color') {
    report(
      site,
      property,
      'a colour ramp (Mode 4) only applies to a colour property, so SimHub ignores this binding',
    );
    return;
  }
  const key = `${site.frame.keyPrefix}/${site.path}/${site.prefix}${property}`;
  const state = bindingState(site.frame.state, key);
  const result = evaluate(Formula?.Expression, site.frame, state.memory);
  const conversion: Conversion =
    'reason' in result
      ? result
      : binding.kind === 'ColorGradient'
        ? sampleGradient(result.value, binding.props)
        : convertResult(result.value, type, binding.props.FormatString);
  if ('value' in conversion) {
    state.last = conversion.value;
    values.set(property, conversion.value);
    return;
  }
  report(site, property, conversion.reason);
  if (state.last !== undefined) values.set(property, state.last);
}

function evaluate(
  expression: string | undefined,
  frame: Frame,
  memory: FormulaContext['time']['memory'],
): { value: FormulaValue } | { reason: string } {
  if (expression === undefined) return { reason: 'the binding has no formula' };
  let parsed = frame.state.formulas.get(expression);
  if (parsed === undefined) {
    parsed = parseFormula(expression);
    frame.state.formulas.set(expression, parsed);
  }
  if ('error' in parsed) {
    return { reason: `syntax error at ${String(parsed.error.position)}: ${parsed.error.message}` };
  }
  const result = evaluateFormula(parsed, {
    ...frame.context,
    time: { nowMs: frame.time.nowMs, random: frame.time.random, memory },
  });
  return 'error' in result
    ? { reason: `formula error at ${String(result.error.position)}: ${result.error.reason}` }
    : result;
}

function report(site: Site, property: string, reason: string): void {
  const problem: BindingProblem = {
    file: site.frame.file.fileName,
    screen: site.frame.screenLabel,
    item: site.item,
    property: `${site.prefix}${property}`,
    reason,
  };
  site.frame.problems.set(JSON.stringify(Object.values(problem)), problem);
}

function itemLabel(kind: string, name: string | undefined): string {
  return name === undefined || name === '' ? `${kind} (unnamed)` : `${kind} "${name}"`;
}

function opaqueLabel(props: Record<string, JsonValue>): string {
  const type = props['$type'];
  const name = props['Name'];
  const kind =
    typeof type === 'string' ? (/\.(\w+), /.exec(type)?.[1] ?? type) : 'Item without $type';
  return itemLabel(kind, typeof name === 'string' ? name : undefined);
}

function isObject(value: JsonValue | undefined): value is Record<string, JsonValue> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sameList<T>(original: readonly T[], computed: readonly T[] | undefined): boolean {
  return computed !== undefined && computed.every((entry, i) => entry === original[i]);
}

function sameBox(a: Box, b: Box): boolean {
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}
