// How SimHub applies bindings in one frame: docs/format/simhub-item-model.md, "Bindings".
import type { FormulaValue } from '../formula/values';
import { childItems, isContainer, type Group } from '../model/containers';
import {
  ADDED_BINDING,
  ITEM_ID,
  type Binding,
  type Bindings,
  type DashboardFile,
  type DashboardVariables,
  type DrawableItemProps,
  type Item,
  type ItemId,
  type JsonValue,
  type Layer,
  type Screen,
  type WidgetItem,
} from '../model/dashboard';
import {
  effective,
  GROUP_ITEM_DEFAULTS,
  LAYER_DEFAULTS,
  MAX_LAYER_REPETITIONS,
} from '../model/defaults';
import type { Box } from '../model/geometry';
import { layoutGroupChildren } from '../model/group-layout';
import { indexOfScreen, screenIdentity } from '../model/screen-identity';
import { beforeRenames, variableIdentity } from '../model/variable-identity';
import { widgetFileNamed } from '../model/widget-files';
import {
  BORDER_STYLE_TARGETS,
  ITEM_TARGETS,
  MARGIN_STYLE_TARGETS,
  PADDING_STYLE_TARGETS,
  type TargetTable,
  type PropertyType,
} from './bindable-properties';
import { blinkPhase } from './blink';
import { convertResult, sampleGradient, type Conversion, type LiveValue } from './convert-result';
import {
  computeVariable,
  computeVariables,
  computeVariablesBeforeScreenRoles,
  keepsOnlyValue,
  type LiveVariables,
  type VariableProblem,
  variableValues,
} from './dashboard-variables';
import {
  computeFormula,
  type FormulaFrame,
  type FrameTime,
  type ScreenNames,
  type TestValues,
} from './live-formula';
import { bindingKey, copyKey, itemKey, passedKey, screenKey, widgetKey } from './item-inspection';
import {
  bindingState,
  variableState,
  widgetState,
  type LiveState,
  type WidgetState,
} from './live-state';
import { childOnWay, isOnWay, wayTo, type Way } from './opened-widget';
import { refreshDue, refreshed, type RefreshSource } from './refresh-limits';
import { reuse } from './reuse-computed';
import { chooseWidgetScreen, enabledScreens, screenLabel, type GameState } from './screen-choice';

export type { FrameTime, TestValues } from './live-formula';

/** A binding the editor could not apply, or warns about, for the editor's problem list. */
export interface BindingProblem {
  readonly file: string;
  readonly screen: string;
  readonly item: string;
  /** The bound property, with its sub-object when there is one (`BorderStyle.BorderColor`). */
  readonly property: string;
  readonly reason: string;
  /**
   * For a binding inside a widget, the `WidgetItem` instance showing it, from the root file down
   * (`Main.djson › Race › WidgetItem "TC"`, then `› Setting.djson › screen 1 › …` when nested).
   */
  readonly widget?: string;
  /**
   * For a binding inside a repeated layer, the copy computing it, outermost layer first
   * (`Layer "Rows" copy 2 › Layer "Cells" copy 1`).
   */
  readonly copy?: string;
  /** Where in the binding's expression it applies, when that is known. */
  readonly position?: number;
  /** The item; the first one when several with the same name have the same problem. */
  readonly itemId?: ItemId;
}

/** The screen a widget instance shows this frame, computed. */
export interface LiveWidgetScreen {
  /** Its index in the widget file's `Screens`. */
  readonly screenIndex: number;
  readonly screen: Screen;
}

/** A shown widget instance's variables at the end of the frame. */
export interface LiveWidgetVariables {
  /** The instance, named as in `BindingProblem.widget`. */
  readonly label: string;
  /** Each variable's value by `VariableName`, as in `LiveVariables.values`. */
  readonly values: ReadonlyMap<string, FormulaValue>;
}

export interface ScreenVariables extends LiveVariables {
  /** Each shown widget instance's variables, keyed by its path as in `LiveScreen.widgets`. */
  readonly widgets: ReadonlyMap<string, LiveWidgetVariables>;
}

export interface LiveScreen {
  /** A copy of the screen with every computed value in place; unchanged objects are shared. */
  readonly screen: Screen;
  /** Each problem once. */
  readonly problems: BindingProblem[];
  /**
   * The file's variables at the end of the frame, and the problems of both variable steps, the
   * widgets' included, and the shown widget instances' variables.
   */
  readonly variables: ScreenVariables;
  /**
   * Each shown widget instance's screen, keyed by the WidgetItem's path: item indices in the screen
   * and its containers joined by `.` (`4.2`); inside a widget, after the instance's path and `/`.
   */
  readonly widgets: ReadonlyMap<string, LiveWidgetScreen>;
  /**
   * The computed children of each extra copy of a layer, keyed by the layer's path (as in
   * `widgets`), `@` and the copy number (`3@2`); the original, copy 1, is the layer's own
   * `Childrens`. The paths of items inside an extra copy start with its key (`3@2.0`).
   */
  readonly layerCopies: ReadonlyMap<string, readonly Item[]>;
}

/** What every file's frame of one `computeScreen` shares. */
interface Shared {
  readonly widgetFiles: readonly DashboardFile[];
  readonly gameState: GameState;
  readonly problems: Map<string, BindingProblem>;
  readonly variableProblems: Map<string, VariableProblem>;
  readonly widgets: Map<string, LiveWidgetScreen>;
  readonly widgetVariables: Map<string, LiveWidgetVariables>;
  readonly layerCopies: Map<string, readonly Item[]>;
}

/** The widget instance a file's frame computes; the root file has none. */
interface Instance {
  /** The instance's path followed by `/`. */
  readonly pathPrefix: string;
  readonly label: string;
}

interface Frame {
  readonly formulas: FormulaFrame;
  readonly screenLabel: string;
  readonly keyPrefix: string;
  readonly shared: Shared;
  readonly instance: Instance | null;
  /** The screens shown from the root down to this frame's, to stop at a widget cycle. */
  readonly shown: ReadonlySet<Screen>;
  /** The repeated layers' copies the items sit in, outermost first, as problems name them. */
  readonly copies: readonly string[];
  /** The extra copies of layers the items sit in, as in their state keys. */
  readonly copyKey: string;
  /** Whether the items sit in an extra copy of a layer, which shows no widget. */
  readonly extraCopy: boolean;
  /**
   * Whether the items sit in an item or a screen inside its refresh limits, so that they keep what
   * they computed last.
   */
  readonly frozen: boolean;
  /** The way from this screen to the widget opened on its own canvas; null when none leads on. */
  readonly way: Way | null;
}

/** Where a binding sits, for its problems and its state key. */
interface Site {
  readonly frame: Frame;
  readonly path: string;
  /** The item's state key. */
  readonly key: string;
  readonly itemId: ItemId | undefined;
  readonly item: string;
  /** `BorderStyle.` etc. for a sub-object, empty for the item itself. */
  readonly prefix: string;
}

/**
 * Computes one frame of `file` showing `screen` (one of `file`'s screens): its dashboard variables,
 * then every binding of the screen, and the widgets it shows, found in `widgetFiles` (the
 * package's widget files). `state` carries what SimHub keeps between frames and is
 * updated; the model is never changed. `beforeScreenRoles` is this frame's
 * `computeVariablesBeforeScreenRoles` result when the caller computed it to choose the screen;
 * without it, that step runs here first.
 * `gameState` chooses the screens of the widgets that follow screen roles.
 * `way` leads to the widget opened on its own canvas, whose results go to its `opening` instead of
 * the screen's.
 */
export function computeScreen(
  file: DashboardFile,
  screen: Screen,
  widgetFiles: readonly DashboardFile[],
  testValues: TestValues,
  time: FrameTime,
  state: LiveState,
  gameState: GameState,
  beforeScreenRoles?: LiveVariables,
  way: Way | null = null,
): LiveScreen {
  const index = file.dashboard.Screens?.indexOf(screen) ?? -1;
  if (index < 0) throw new Error(`The screen is not one of ${file.fileName}'s screens`);
  const before =
    beforeScreenRoles ?? computeVariablesBeforeScreenRoles(file, testValues, time, state);
  const name = screen.Name ?? null;
  const passed = new Map<string, FormulaValue>();
  const after = computeVariables(
    {
      file,
      testValues,
      time,
      state,
      screenNames: { active: name, root: state.rootScreenName },
      passed,
      repeatIndices: [],
    },
    false,
  );
  state.rootScreenName = name;
  const shared = newShared(widgetFiles, gameState);
  addVariableProblems(shared, [...before.problems, ...after.problems], null);
  const names = { active: name, root: name };
  const computed = computeRootScreen(
    file,
    screen,
    index,
    names,
    testValues,
    time,
    state,
    shared,
    way,
  );
  return liveScreen(computed, after.values, shared);
}

function liveScreen(screen: Screen, values: LiveVariables['values'], shared: Shared): LiveScreen {
  return {
    screen,
    problems: [...shared.problems.values()],
    variables: {
      values,
      problems: [...shared.variableProblems.values()],
      widgets: shared.widgetVariables,
    },
    widgets: shared.widgets,
    layerCopies: shared.layerCopies,
  };
}

/** A layer screen drawn with the main screen this frame, computed. */
export interface LiveLayerScreen {
  /** Its index in the file's `Screens`. */
  readonly screenIndex: number;
  /** As `LiveScreen.screen`. */
  readonly screen: Screen;
  /** Each problem of its bindings once. */
  readonly problems: BindingProblem[];
  /** The variables of the widget instances it shows, and their problems. */
  readonly variables: Omit<ScreenVariables, 'values'>;
  /** As `LiveScreen.widgets`, for its own items. */
  readonly widgets: ReadonlyMap<string, LiveWidgetScreen>;
  /** As `LiveScreen.layerCopies`, for its own items. */
  readonly layerCopies: ReadonlyMap<string, readonly Item[]>;
}

/**
 * Computes the bindings of `file`'s screen `screenIndex`, a layer screen drawn with the main
 * screen, after the main screen's `computeScreen` of the same frame, whose variables it reads.
 * Its items keep their own state, keyed by their own screen.
 */
export function computeLayerScreen(
  file: DashboardFile,
  screenIndex: number,
  widgetFiles: readonly DashboardFile[],
  testValues: TestValues,
  time: FrameTime,
  state: LiveState,
  gameState: GameState,
): LiveLayerScreen {
  const screen = file.dashboard.Screens?.[screenIndex];
  if (screen === undefined)
    throw new Error(`${file.fileName} has no screen ${String(screenIndex)}`);
  const shared = newShared(widgetFiles, gameState);
  const names = { active: screen.Name ?? null, root: state.rootScreenName };
  const computed = computeRootScreen(
    file,
    screen,
    screenIndex,
    names,
    testValues,
    time,
    state,
    shared,
    null,
  );
  return {
    screenIndex,
    screen: computed,
    problems: [...shared.problems.values()],
    variables: { problems: [...shared.variableProblems.values()], widgets: shared.widgetVariables },
    widgets: shared.widgets,
    layerCopies: shared.layerCopies,
  };
}

function newShared(widgetFiles: readonly DashboardFile[], gameState: GameState): Shared {
  return {
    widgetFiles,
    gameState,
    problems: new Map(),
    variableProblems: new Map(),
    widgets: new Map(),
    widgetVariables: new Map(),
    layerCopies: new Map(),
  };
}

/** Computes the items of a screen of the root file, not of a widget. */
function computeRootScreen(
  file: DashboardFile,
  screen: Screen,
  index: number,
  screenNames: ScreenNames,
  testValues: TestValues,
  time: FrameTime,
  state: LiveState,
  shared: Shared,
  way: Way | null,
): Screen {
  return computeScreenItems(screen, {
    formulas: {
      file,
      testValues,
      time,
      state,
      screenNames,
      passed: new Map(),
      repeatIndices: [],
    },
    screenLabel: screenLabel(screen, index),
    keyPrefix: screenKey(file.fileName, screenIdentity(screen, index)),
    shared,
    instance: null,
    shown: new Set([screen]),
    copies: [],
    copyKey: '',
    extraCopy: false,
    frozen: false,
    way,
  });
}

function computeScreenItems(screen: Screen, frame: Frame): Screen {
  const { state, time } = frame.formulas;
  const source: RefreshSource = {
    node: screen,
    widgetFiles: frame.shared.widgetFiles,
    size: sizeOf(frame.formulas.file),
  };
  const frozen = frame.frozen || !refreshDue(state.refreshes, frame.keyPrefix, source, time.nowMs);
  if (!frozen) refreshed(state.refreshes, frame.keyPrefix, source, screen, time.nowMs);
  const items = screen.Items;
  const screenFrame = frozen === frame.frozen ? frame : { ...frame, frozen };
  const computed = items?.map((item, i) => computeItem(item, String(i), screenFrame));
  return items === undefined || sameList(items, computed)
    ? screen
    : reuse(frame.formulas.state.screens, frame.keyPrefix, screen, { ...screen, Items: computed });
}

function sizeOf({ dashboard }: DashboardFile): string {
  return `${String(dashboard.BaseWidth)}x${String(dashboard.BaseHeight)}`;
}

function addVariableProblems(
  shared: Shared,
  problems: readonly VariableProblem[],
  instance: Instance | null,
): void {
  for (const problem of problems) {
    const labelled = instance === null ? problem : { ...problem, widget: instance.label };
    shared.variableProblems.set(JSON.stringify(Object.values(labelled)), labelled);
  }
}

/**
 * Computes the widget a computed `WidgetItem` shows: the variables it passes, in the parent's
 * frame, then the widget file's frame on the screen it selects, with the instance's own state. An
 * item on the way to the opened widget shows the file and screen held open.
 */
function computeWidget(props: WidgetItem['props'], written: WidgetItem['props'], site: Site): void {
  const { frame } = site;
  const way = frame.way?.step.path === site.path ? frame.way : null;
  const passed = computePassedVariables(props.Variables, site);
  const file = way?.step.file ?? widgetFileNamed(frame.shared.widgetFiles, props.FileName);
  const screens = file?.dashboard.Screens ?? [];
  // The renderer reports a missing widget file or screen.
  if (file === undefined || screens.length === 0) return;
  const widget = widgetState(frame.formulas.state, widgetKey(site.key, file));
  const wanted = props.InitialScreenIndex ?? 0;
  const selected = Number.isFinite(wanted)
    ? Math.min(Math.max(Math.trunc(wanted), 0), screens.length - 1)
    : 0;
  if (selected !== wanted) {
    report(
      site,
      'InitialScreenIndex',
      `${String(wanted)} selects no screen of ${file.fileName}, so its screen ${String(selected + 1)} is shown`,
    );
  }
  // A fixed page wins over roles and activation: SimHub deletes the other screens.
  const fixed =
    props.FreezePageChanges === true ? frozenScreen(widget, screens, written, selected) : undefined;
  const activated = fixed === undefined && props.EnableScreenRolesAndActivation === true;
  const path = `${frame.instance?.pathPrefix ?? ''}${site.path}`;
  const label = [
    ...(frame.instance === null ? [] : [frame.instance.label]),
    frame.formulas.file.fileName,
    frame.screenLabel,
    ...frame.copies,
    site.item,
  ].join(' › ');
  const instance: Instance = { pathPrefix: `${path}/`, label };
  const { testValues, time } = frame.formulas;
  const { root } = frame.formulas.screenNames;
  // With roles and activation the screen is chosen after the first variable step, which then
  // reads the screen shown last (docs/format/simhub-item-model.md, "Widgets in a frame").
  let index = fixed ?? selected;
  const last = activated
    ? widget.state.rootScreenName
    : (screens[way?.step.screenIndex ?? index]?.Name ?? null);
  const formulas: FormulaFrame = {
    file,
    testValues,
    time,
    state: widget.state,
    screenNames: { active: last, root },
    passed,
    repeatIndices: [],
  };
  const before = frame.frozen ? null : computeVariables(formulas, true);
  if (activated) {
    if (frame.frozen) {
      const current = indexOfScreen(screens, widget.state.screenChoice.current ?? '');
      index = current < 0 ? selected : current;
    } else {
      const chosen = chooseWidgetScreen(formulas, frame.shared.gameState, widget, selected);
      index = chosen.screenIndex;
      widget.screenProblems = chosen.problems;
    }
    for (const problem of widget.screenProblems) {
      report(
        site,
        'EnableScreenRolesAndActivation',
        `${problem.file} › ${problem.screen} ${problem.property}: ${problem.reason}`,
      );
    }
  }
  // The opened copy's screen formulas, for the editor, also when its item ignores them.
  if (way !== null && way.rest.length === 0 && !activated && !frame.frozen) {
    enabledScreens(formulas);
  }
  if (way !== null) {
    way.opening.pages.push(index);
    index = way.step.screenIndex ?? index;
  }
  const screen = screens[index];
  // The renderer reports the cycle. The way to the opened widget has an end, a cycle or not.
  if (screen === undefined || (way === null && frame.shown.has(screen))) return;
  const names = { active: screen.Name ?? null, root };
  widget.state.rootScreenName = names.active;
  if (before !== null) {
    const after = computeVariables({ ...formulas, screenNames: names }, false);
    widget.variableProblems = [...before.problems, ...after.problems];
  }
  const opened = way !== null && way.rest.length === 0;
  const { gameState, widgetFiles } = frame.shared;
  const shared = opened ? newShared(widgetFiles, gameState) : frame.shared;
  addVariableProblems(shared, widget.variableProblems, opened ? null : instance);
  const values = variableValues(file, widget.state);
  if (!opened) shared.widgetVariables.set(path, { label, values });
  const computed = computeScreenItems(screen, {
    formulas: { ...formulas, screenNames: names },
    screenLabel: screenLabel(screen, index),
    keyPrefix: screenKey(file.fileName, screenIdentity(screen, index)),
    shared,
    instance: opened ? null : instance,
    shown: new Set([...frame.shown, screen]),
    copies: [],
    copyKey: '',
    extraCopy: false,
    frozen: frame.frozen,
    way: way === null ? null : wayTo(way.rest, way.opening),
  });
  if (!opened) {
    shared.widgets.set(path, { screenIndex: index, screen: computed });
    return;
  }
  const { opening } = way;
  opening.opened = {
    live: liveScreen(computed, values, shared),
    screenIndex: index,
    pages: opening.pages,
    hidden: opening.hidden,
    roles: activated,
    state: widget.state,
  };
}

/** The screen a widget with `FreezePageChanges` keeps, chosen again when the user edits the choice. */
function frozenScreen(
  widget: WidgetState,
  screens: readonly Screen[],
  { InitialScreenIndex, FreezePageChanges }: WidgetItem['props'],
  selected: number,
): number {
  const named = InitialScreenIndex ?? 0;
  const screen = screens[named];
  const written = screen === undefined ? String(named) : screenIdentity(screen, named);
  const kept = widget.frozen;
  const index = kept === undefined ? -1 : indexOfScreen(screens, kept.screen);
  if (index >= 0 && kept?.written === written && kept.FreezePageChanges === FreezePageChanges) {
    return index;
  }
  widget.frozen = {
    screen: screenIdentity(screens[selected], selected),
    written,
    FreezePageChanges,
  };
  return selected;
}

function computeItem(item: Item, path: string, frame: Frame): Item {
  const key = itemKey(item[ITEM_ID], frame.keyPrefix, path, frame.copyKey);
  const { state, time } = frame.formulas;
  const holdsItems = item.kind === 'WidgetItem' || isContainer(item);
  const source: RefreshSource = {
    node: item,
    widgetFiles: holdsItems ? frame.shared.widgetFiles : [],
    size: sizeOf(frame.formulas.file),
  };
  const frozen = frame.frozen || !refreshDue(state.refreshes, key, source, time.nowMs);
  const itemFrame = frozen === frame.frozen ? frame : { ...frame, frozen };
  const site: Site = {
    frame: itemFrame,
    path,
    key,
    itemId: item[ITEM_ID],
    item: problemItemLabel(item),
    prefix: '',
  };
  const computed = computeNewItem(item, site);
  if (!frozen) {
    const limits = computed.kind === 'Opaque' ? {} : computed.props;
    refreshed(state.refreshes, key, source, limits, time.nowMs);
  }
  return reuse(state.items, key, item, withBlink(computed, site));
}

/** The computed item as drawn in its blink phase. */
function withBlink(item: Item, site: Site): Item {
  if (item.kind === 'Opaque' || item.props.Visible === false) return item;
  const phase = blinkPhase(item.props, site.frame.formulas.time.nowMs);
  if (phase === 'on') return item;
  // Opacity rather than Visible keeps it in its group's layout: docs/format/simhub-item-model.md.
  if (phase === 'off') return withProps(item, { ...item.props, Opacity: 0 });
  report(site, 'BlinkDelay', phase.reason);
  return item;
}

function computeNewItem(item: Item, site: Site): Item {
  if (item.kind === 'Opaque') {
    const bindings = item.props['Bindings'];
    if (isObject(bindings) && Object.keys(bindings).length > 0) {
      report(
        site,
        'Bindings',
        'the editor does not know this item type, so its bindings are not computed',
      );
    }
    return item;
  }
  const targets = ITEM_TARGETS[item.kind];
  const bindings = item.props.Bindings ?? {};
  const first = item.kind === 'Layer' ? ['Visible', 'Repetitions'] : ['Visible'];
  const values = new Map<string, LiveValue>();
  for (const property of first) {
    const binding = bindings[property];
    if (binding !== undefined) applyBinding(binding, property, targets, item.props, site, values);
  }
  const hidden =
    (values.get('Visible') ?? item.props.Visible) === false ||
    (item.kind === 'Layer' && extraCopies(withValues(item.props, values)) < 0);
  if (hidden) {
    const { way } = site.frame;
    if (way === null || !isOnWay(way, site.path)) {
      return withProps(item, withValues(item.props, values));
    }
    way.opening.hidden = true;
    if (isContainer(item)) {
      const extra = item.kind === 'Layer' ? extraCopies(withValues(item.props, values)) : 0;
      computeOnWay(childItems(item), way, frameOfCopy(site, 1, extra), site.path);
      return withProps(item, withValues(item.props, values));
    }
  }
  for (const [property, binding] of Object.entries(bindings)) {
    if (!first.includes(property)) {
      applyBinding(binding, property, targets, item.props, site, values);
    }
  }

  switch (item.kind) {
    case 'Layer':
      return withProps(item, computeLayer(withValues(item.props, values), site));
    case 'GroupItem':
      return withProps(item, computeGroup(item.props, values, site));
    case 'ButtonItem':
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
    case 'ArcGaugeItem':
      return withProps(item, withBorderStyle(withValues(item.props, values), site));
    case 'WidgetItem': {
      const props = withBorderStyle(withValues(item.props, values), site);
      if (!site.frame.extraCopy) computeWidget(props, item.props, site);
      return withProps(item, props);
    }
    default:
      // Fails to compile when the model gains a kind this switch does not compute.
      item satisfies never;
      return item;
  }
}

/**
 * The number of extra copies a layer draws: below 0 when `Repetitions` hides it, 0 when the count
 * is not a whole number, at most the editor's limit.
 */
function extraCopies(props: Layer['props']): number {
  const repetitions = effective(props, LAYER_DEFAULTS, 'Repetitions');
  if (Number.isFinite(repetitions) && repetitions <= -1) return -1;
  return Number.isInteger(repetitions) ? Math.min(repetitions, MAX_LAYER_REPETITIONS) : 0;
}

/**
 * Computes the layer's children once per copy, each copy with its own number for `repeatindex()`
 * and its own paths; the extra copies' children go to `layerCopies`. A layer without extra copies
 * leaves the enclosing copies' numbers as they are.
 */
function computeLayer(props: Layer['props'], site: Site): Layer['props'] {
  const { frame, path } = site;
  const children = props.Childrens;
  if (children === undefined) return props;
  const extra = extraCopies(props);
  let original = children;
  for (let copy = 1; copy <= extra + 1; copy++) {
    const copyPath = copy === 1 ? path : `${path}@${String(copy)}`;
    const copyFrame = frameOfCopy(site, copy, extra);
    const computed = children.map((child, i) =>
      computeItem(child, `${copyPath}.${String(i)}`, copyFrame),
    );
    if (copy === 1) original = computed;
    else frame.shared.layerCopies.set(`${frame.instance?.pathPrefix ?? ''}${copyPath}`, computed);
  }
  return sameList(children, original) ? props : { ...props, Childrens: original };
}

/** The frame of the items in copy `copy` of the layer at `site`, which has `extra` extra copies. */
function frameOfCopy({ frame, item, key }: Site, copy: number, extra: number): Frame {
  if (extra <= 0) return frame;
  return {
    ...frame,
    formulas: { ...frame.formulas, repeatIndices: [...frame.formulas.repeatIndices, copy] },
    copies: [...frame.copies, `${item} copy ${String(copy)}`],
    copyKey: copy === 1 ? frame.copyKey : copyKey(key, copy),
    extraCopy: frame.extraCopy || copy > 1,
  };
}

/** Computes what leads to the opened widget in a hidden container, and nothing else in it. */
function computeOnWay(children: readonly Item[], way: Way, frame: Frame, path: string): void {
  const index = childOnWay(way, path);
  const child = children[index];
  if (child !== undefined) computeItem(child, `${path}.${String(index)}`, frame);
}

/** This frame's values of the variables a `WidgetItem` passes, computed in the parent's frame. */
function computePassedVariables(
  variables: DashboardVariables | undefined,
  site: Site,
): Map<string, FormulaValue> {
  const passed = new Map<string, FormulaValue>();
  (variables?.DashboardVariables ?? []).forEach((variable, index) => {
    const name = variable.VariableName ?? '';
    const property = `Variables.${name}`;
    const current = variableState(
      site.frame.formulas.state,
      passedKey(site.key, variableIdentity(variable, index)),
    );
    if (!site.frame.frozen) {
      const problems: string[] = [];
      if (!keepsOnlyValue(variable, current)) {
        current.computed = true;
        current.formula = beforeRenames(variable.ValueExpression);
        current.failure = undefined;
        const result = computeVariable(
          variable,
          site.frame.formulas,
          current.memory,
          (reason) => {
            problems.push(reason);
          },
          (failure) => {
            current.failure = { ...failure, source: variable.ValueExpression?.Expression ?? '' };
          },
        );
        if ('value' in result) current.value = result.value;
        else problems.push(result.reason);
        current.failed = !('value' in result);
      }
      current.problems = problems;
    }
    for (const reason of current.problems) report(site, property, reason);
    if (!passed.has(name.toLowerCase())) passed.set(name.toLowerCase(), current.value);
  });
  return passed;
}

function computeGroup<P extends Group['props']>(
  group: P,
  values: Map<string, LiveValue>,
  site: Site,
): P {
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
function layOut(group: Group['props'], children: Item[], site: Site): Item[] {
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
    const { keyPrefix, copyKey: copies } = site.frame;
    const key = itemKey(child[ITEM_ID], keyPrefix, `${site.path}.${String(i)}`, copies);
    return reuse(site.frame.formulas.state.items, `${key} placed`, child, moved(child, position));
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

export function childBox(child: Item): Box | null {
  return child.props['Visible'] === false ? null : writtenBox(child);
}

export function writtenBox(child: Item): Box | null {
  if (child.kind === 'Layer') return null;
  const props = child.kind === 'Opaque' ? opaqueBoxKeys(child.props) : child.props;
  const { Left, Top, Width, Height } = props;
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
    applyBinding(binding, property, targets, object, sub, values);
  }
  return withValues(object, values);
}

function withValues<P extends object>(props: P, values: ReadonlyMap<string, LiveValue>): P {
  return values.size === 0 ? props : Object.assign({ ...props }, Object.fromEntries(values));
}

export function checkedBinding(
  binding: Binding,
  property: string,
  targets: TargetTable,
): { reason: string } | { type: PropertyType; binding: Exclude<Binding, { kind: 'Opaque' }> } {
  if (binding.kind === 'Opaque') {
    const mode = binding.props['Mode'];
    return { reason: `binding Mode ${JSON.stringify(mode ?? null)} is not one SimHub knows` };
  }
  const type = targets.get(property);
  if (type === undefined) {
    return { reason: 'the item has no such property, so SimHub ignores this binding' };
  }
  if (type === 'unbindable') {
    return {
      reason:
        'SimHub cannot bind this property (not text, number, true/false, colour or brush), so it ignores this binding',
    };
  }
  const { Formula } = binding.props;
  const interpreter = Formula?.Interpreter ?? 0;
  if (interpreter === 1) {
    return { reason: 'JavaScript formulas are not supported; the written value is kept' };
  }
  if (interpreter !== 0) {
    return {
      reason: `formula Interpreter ${String(interpreter)} is unknown; the written value is kept`,
    };
  }
  if (binding.kind === 'ColorGradient' && type !== 'Color') {
    return {
      reason:
        'a colour scale (Mode 4) only applies to a colour property, so SimHub ignores this binding',
    };
  }
  return { type, binding };
}

/**
 * Computes one binding of `owner` (an item's props or a sub-object) into `values`; leaves `values`
 * alone when SimHub would not set it.
 */
function applyBinding(
  input: Binding,
  property: string,
  targets: TargetTable,
  owner: object,
  site: Site,
  values: Map<string, LiveValue>,
): void {
  const checked = checkedBinding(input, property, targets);
  if ('reason' in checked) {
    report(site, property, checked.reason);
    return;
  }
  const { type, binding } = checked;
  const { Formula } = binding.props;
  const key = bindingKey(site.key, `${site.prefix}${property}`);
  const state = bindingState(site.frame.formulas.state, key, binding[ADDED_BINDING]);
  if (!site.frame.frozen) {
    const problems: string[] = [];
    state.failure = undefined;
    const source = Formula?.Expression;
    const result =
      source === undefined
        ? { reason: 'the binding has no formula' }
        : computeFormula(
            source,
            site.frame.formulas,
            state.memory,
            (reason) => {
              problems.push(reason);
            },
            (failure) => {
              state.failure = { ...failure, source };
            },
          );
    state.result = 'value' in result ? result.value : undefined;
    state.format =
      type === 'string' && binding.kind === 'Formula' ? binding.props.FormatString : undefined;
    const written: unknown = Reflect.get(owner, property);
    if (state.written !== written) state.last = undefined;
    state.written = written;
    const conversion: Conversion =
      'reason' in result
        ? result
        : binding.kind === 'ColorGradient'
          ? sampleGradient(result.value, binding.props)
          : convertResult(result.value, type, binding.props.FormatString);
    if ('value' in conversion) state.last = conversion.value;
    else problems.push(conversion.reason);
    state.problems = problems;
  }
  for (const reason of state.problems) {
    const { failure } = state;
    report(site, property, reason, failure?.reason === reason ? failure.from : undefined);
  }
  if (state.last !== undefined) values.set(property, state.last);
}

function report(site: Site, property: string, reason: string, position?: number): void {
  const { instance } = site.frame;
  const problem: BindingProblem = {
    file: site.frame.formulas.file.fileName,
    screen: site.frame.screenLabel,
    item: site.item,
    property: `${site.prefix}${property}`,
    reason,
    ...(instance === null ? {} : { widget: instance.label }),
    ...(site.frame.copies.length === 0 ? {} : { copy: site.frame.copies.join(' › ') }),
  };
  const { problems } = site.frame.shared;
  const text = JSON.stringify(Object.values(problem));
  if (problems.has(text)) return;
  const place = position === undefined ? {} : { position };
  problems.set(text, { ...problem, ...place, itemId: site.itemId });
}

/** The item as problems name it (`BindingProblem.item`). */
export function problemItemLabel(item: Item): string {
  return item.kind === 'Opaque' ? opaqueLabel(item.props) : itemLabel(item.kind, item.props.Name);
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
