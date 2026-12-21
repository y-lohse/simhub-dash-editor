// How SimHub applies bindings in one frame: docs/format/simhub-item-model.md, "Bindings".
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
import {
  computeVariables,
  computeVariablesBeforeScreenRoles,
  type LiveVariables,
  type VariableProblem,
} from './dashboard-variables';
import { computeFormula, type FormulaFrame, type FrameTime, type TestValues } from './live-formula';
import { bindingState, type LiveState } from './live-state';
import { reuse } from './reuse-computed';

export type { FrameTime, TestValues } from './live-formula';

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
  /** The file's variables at the end of the frame, and the problems of both variable steps. */
  readonly variables: LiveVariables;
}

interface Frame {
  readonly formulas: FormulaFrame;
  readonly screenLabel: string;
  readonly keyPrefix: string;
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

/**
 * Computes one frame of `file` showing `screen` (one of `file`'s screens): its dashboard variables,
 * then every binding of the screen. `state` carries what SimHub keeps between frames and is
 * updated; the model is never changed. `beforeScreenRoles` is this frame's
 * `computeVariablesBeforeScreenRoles` result when the caller computed it to choose the screen;
 * without it, that step runs here first.
 */
export function computeScreen(
  file: DashboardFile,
  screen: Screen,
  testValues: TestValues,
  time: FrameTime,
  state: LiveState,
  beforeScreenRoles?: LiveVariables,
): LiveScreen {
  const index = file.dashboard.Screens?.indexOf(screen) ?? -1;
  if (index < 0) throw new Error(`The screen is not one of ${file.fileName}'s screens`);
  const before =
    beforeScreenRoles ?? computeVariablesBeforeScreenRoles(file, testValues, time, state);
  const name = screen.Name ?? null;
  const after = computeVariables(
    { file, testValues, time, state, screenNames: { active: name, root: state.rootScreenName } },
    false,
  );
  state.rootScreenName = name;
  const frame: Frame = {
    formulas: { file, testValues, time, state, screenNames: { active: name, root: name } },
    screenLabel: screen.Name ?? `screen ${String(index + 1)}`,
    keyPrefix: `${file.fileName}/${String(index)}`,
    problems: new Map(),
  };
  const items = screen.Items;
  const computed = items?.map((item, i) => computeItem(item, String(i), frame));
  const variableProblems = new Map<string, VariableProblem>();
  for (const problem of [...before.problems, ...after.problems]) {
    variableProblems.set(JSON.stringify(Object.values(problem)), problem);
  }
  return {
    screen:
      items === undefined || sameList(items, computed)
        ? screen
        : reuse(state.screens, frame.keyPrefix, screen, { ...screen, Items: computed }),
    problems: [...frame.problems.values()],
    variables: { values: after.values, problems: [...variableProblems.values()] },
  };
}

function computeItem(item: Item, path: string, frame: Frame): Item {
  const key = `${frame.keyPrefix}/${path}`;
  return reuse(frame.formulas.state.items, key, item, computeNewItem(item, path, frame));
}

function computeNewItem(item: Item, path: string, frame: Frame): Item {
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
    site,
  );
  return sameList(children, computed) ? props : { ...props, Childrens: computed };
}

/** The group's layout, applied to the computed children as SimHub's model applies it. */
function layOut(group: GroupItem['props'], children: Item[], site: Site): Item[] {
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
    const position = { Left: box.left, Top: box.top, Width: box.width, Height: box.height };
    const key = `${site.frame.keyPrefix}/${site.path}.${String(i)} placed`;
    return reuse(site.frame.formulas.state.items, key, child, moved(child, position));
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
  const state = bindingState(site.frame.formulas.state, key);
  const result =
    Formula?.Expression === undefined
      ? { reason: 'the binding has no formula' }
      : computeFormula(Formula.Expression, site.frame.formulas, state.memory, (reason) => {
          report(site, property, reason);
        });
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

function report(site: Site, property: string, reason: string): void {
  const problem: BindingProblem = {
    file: site.frame.formulas.file.fileName,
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
