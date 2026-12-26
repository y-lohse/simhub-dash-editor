// Where items are drawn: shared by the drawing (render-screen.ts) and the outlines
// (item-outlines.ts), so that the two cannot disagree.
import {
  INVALID_VALUES,
  type Dashboard,
  type Item,
  type Layer,
  type Screen,
  type WidgetItem,
} from '../model/dashboard';
import type { Group } from '../model/containers';
import {
  DRAWABLE_ITEM_DEFAULTS,
  effective,
  GROUP_ITEM_DEFAULTS,
  ITEM_DEFAULTS,
  LAYER_DEFAULTS,
  MAX_LAYER_REPETITIONS,
} from '../model/defaults';
import type { Turn } from '../model/geometry';
import { layoutGroupChildren } from '../model/group-layout';
import { translation, turnAboutCentre, type Box, type Matrix, type Size } from './geometry';
import { imageItemBox, shownImage } from './image-item';
import { itemLabel, ownBox, sharedProperties, type SharedProperties } from './item-properties';
import type { ScreenAssets, WidgetAssets, WidgetScreen } from './render-screen';

const MAX_COPY_VISITS = 10_000;

export interface CopyBudget {
  remaining: number;
}

export function newCopyBudget(): CopyBudget {
  return { remaining: MAX_COPY_VISITS };
}

export function takeCopyVisits(budget: CopyBudget, visits: number, warnings: string[]): boolean {
  if (budget.remaining >= visits) {
    budget.remaining -= visits;
    return true;
  }
  if (budget.remaining >= 0) {
    warnings.push(
      `Layer copies exceed the editor's ${String(MAX_COPY_VISITS)} draw-visit limit; remaining copies are skipped.`,
    );
    budget.remaining = -1;
  }
  return false;
}

/** The dashboard's `BaseWidth` × `BaseHeight`; null when either is missing or not positive. */
export function baseSize(dashboard: Dashboard): Size | null {
  const { BaseWidth, BaseHeight } = dashboard;
  if (BaseWidth === undefined || BaseHeight === undefined) return null;
  if (
    !Number.isFinite(BaseWidth) ||
    !Number.isFinite(BaseHeight) ||
    BaseWidth <= 0 ||
    BaseHeight <= 0
  )
    return null;
  return { width: BaseWidth, height: BaseHeight };
}

export function opacityFraction(props: SharedProperties): number {
  const opacity = effective(props, ITEM_DEFAULTS, 'Opacity');
  return Math.min(1, Math.max(0, opacity / 100));
}

export function itemTurn(props: SharedProperties): Turn {
  return {
    skewX: effective(props, DRAWABLE_ITEM_DEFAULTS, 'SkewAngleX'),
    skewY: effective(props, DRAWABLE_ITEM_DEFAULTS, 'SkewAngleY'),
    rotation: effective(props, DRAWABLE_ITEM_DEFAULTS, 'Rotation'),
  };
}

/** The item's own skew and rotation, about the centre of the box it is drawn in. */
export function itemTransform(props: SharedProperties, box: Box): Matrix {
  return turnAboutCentre(box, itemTurn(props));
}

/** WPF's `MAX_RADIUS`; see docs/format/simhub-item-model.md, "Effects". */
const MAX_BLUR_RADIUS = 100;

/** How far the item's `BlurRadius` spreads it, in its own pixels; 0 without a blur. */
export function blurRadius(item: Item): number {
  if (item.kind === 'Opaque') return 0;
  const radius = Math.trunc(effective(item.props, ITEM_DEFAULTS, 'BlurRadius'));
  return Math.max(0, Math.min(MAX_BLUR_RADIUS, radius));
}

/** `blurRadius` as the editor draws it: groups and layers are drawn without their blur. */
export function drawnBlurRadius(item: Item): number {
  return item.kind === 'GroupItem' || item.kind === 'Layer' ? 0 : blurRadius(item);
}

/**
 * The box of an item that is not a layer, in its container's coordinates and before its rotation,
 * or the box keys it lacks. `placed` is the box a parent GroupItem's layout gives it, instead of its
 * own. A widget's is its written box: see `widgetBox`.
 */
export function itemBox(
  item: Item,
  placed: Box | undefined,
  images: ScreenAssets<Size>['images'],
  warnings: string[],
): { ok: true; box: Box } | { ok: false; missing: string[] } {
  const props = sharedProperties(item);
  const written =
    placed !== undefined
      ? { ok: true as const, box: placed }
      : ownBox(
          item.kind === 'WidgetItem' && item.props.AutoSize === true
            ? { ...props, Width: props.Width ?? 0, Height: props.Height ?? 0 }
            : props,
        );
  if (!written.ok || (item.kind !== 'ImageItem' && item.kind !== 'ButtonItem')) return written;
  const image = shownImage(item.props, images);
  return {
    ok: true,
    box: imageItemBox(item.props, written.box, image, itemLabel(item), warnings),
  };
}

export function widgetFile<Bitmap>(
  item: WidgetItem,
  widgets: ScreenAssets<Bitmap>['widgets'],
): WidgetAssets<Bitmap> | undefined {
  const name = item.props.FileName;
  return name === undefined ? undefined : widgets.get(name.toLowerCase());
}

/** What a WidgetItem shows, or why it cannot. */
export type ShownWidget<Bitmap> =
  | {
      ok: true;
      widget: WidgetAssets<Bitmap>;
      base: Size;
      screenIndex: number;
      /** The screen as its file has it. */
      screen: Screen;
      computed: WidgetScreen | undefined;
    }
  | { ok: false; reason: string };

/** `activeScreens` are the screens the widget is drawn in, to stop at a cycle. */
export function shownWidget<Bitmap>(
  item: WidgetItem,
  path: string,
  { widgets, widgetScreens }: Pick<ScreenAssets<Bitmap>, 'widgets' | 'widgetScreens'>,
  activeScreens: ReadonlySet<Screen>,
): ShownWidget<Bitmap> {
  const { FileName, InitialScreenIndex } = item.props;
  const widget = widgetFile(item, widgets);
  if (!FileName) return { ok: false, reason: 'no widget FileName' };
  if (widget === undefined) return { ok: false, reason: `widget file "${FileName}" is missing` };
  const base = baseSize(widget.dashboard);
  if (base === null) {
    return { ok: false, reason: `"${FileName}" has no valid BaseWidth and BaseHeight` };
  }
  const computed = widgetScreens.get(path);
  const screenIndex = computed?.screenIndex ?? InitialScreenIndex;
  const screen = screenIndex === undefined ? undefined : widget.dashboard.Screens?.[screenIndex];
  if (screenIndex === undefined || screen === undefined) {
    return {
      ok: false,
      reason: `InitialScreenIndex ${String(InitialScreenIndex ?? '(missing)')} does not select a screen in "${FileName}"`,
    };
  }
  if (activeScreens.has(screen)) {
    return {
      ok: false,
      reason: `widget cycle at "${FileName}" screen ${String(InitialScreenIndex)}`,
    };
  }
  return { ok: true, widget, base, screenIndex, screen, computed };
}

/** The box of a widget that shows a file of size `base`. */
export function widgetBox(item: WidgetItem, written: Box, base: Size): Box {
  return item.props.AutoSize === true ? { ...written, ...base } : written;
}

/** From the coordinates of a group's children to those of the group's box. */
export function groupContents(box: Box): Matrix {
  return translation(box.left, box.top);
}

/** From the coordinates of a widget's screen, of size `base`, to those of the widget's `box`. */
export function widgetContents(box: Box, base: Size): Matrix {
  return translation(box.left + (box.width - base.width) / 2, box.top);
}

/** The box the group's layout gives each child; undefined for one that keeps its own. */
export function groupChildBoxes(
  group: Group,
  box: Box,
  inLayerCopy: boolean,
  warnings: string[],
): (Box | undefined)[] {
  const label = itemLabel(group);
  const children = group.props.Childrens ?? [];
  const positioning = effective<Group['props'], typeof GROUP_ITEM_DEFAULTS, 'ChildsPositioning'>(
    group.props,
    GROUP_ITEM_DEFAULTS,
    'ChildsPositioning',
  );
  const boxes = children.map((child) => {
    if (skippedByLayout(child, inLayerCopy)) return null;
    const own = ownBox(sharedProperties(child));
    return own.ok ? own.box : null;
  });
  const placed = layoutGroupChildren(group.props, box, boxes, label, warnings);
  if (positioning === 1 || positioning === 2) {
    for (const [index, child] of children.entries()) {
      if (boxes[index] === null && !skippedByLayout(child, inLayerCopy)) {
        warnings.push(
          `${label} stacks its items, but ${itemLabel(child)} has no box and is left out, so its other items may be placed differently from SimHub.`,
        );
      }
    }
  }
  return placed.map((child) => child ?? undefined);
}

function skippedByLayout(child: Item, inLayerCopy: boolean): boolean {
  return (
    child.kind === 'Layer' ||
    (inLayerCopy && child.kind === 'WidgetItem') ||
    sharedProperties(child).Visible === false
  );
}

/** How far a layer's extra copies repeat; `repetitions` is below 0 for a layer they hide. */
export interface LayerRepetitions {
  repetitions: number;
  left: number;
  top: number;
}

export function layerRepetitions(
  layer: Layer,
  label: string,
  warnings: string[],
): LayerRepetitions {
  const { props } = layer;
  const repetitions = effective(props, LAYER_DEFAULTS, 'Repetitions');
  const left = effective(props, LAYER_DEFAULTS, 'RepeatLeftOffset');
  const top = effective(props, LAYER_DEFAULTS, 'RepeatTopOffset');
  const capped = Math.min(repetitions, MAX_LAYER_REPETITIONS);
  const invalid = ['Repetitions', 'RepeatLeftOffset', 'RepeatTopOffset'].filter((key) => {
    if (props[INVALID_VALUES]?.some((entry) => entry.key === key) && !(key in props)) return true;
    if (key === 'Repetitions') {
      return !Number.isFinite(repetitions) || (repetitions > -1 && !Number.isInteger(repetitions));
    }
    const offset = key === 'RepeatLeftOffset' ? left : top;
    return !Number.isFinite(offset) || (capped > 0 && !Number.isFinite(capped * offset));
  });
  if (invalid.length > 0) {
    const hidden = Number.isFinite(repetitions) && repetitions <= -1;
    warnings.push(
      `${label} has invalid ${invalid.join(', ')}; ${hidden ? 'the layer stays hidden' : 'only the original is drawn'}.`,
    );
    return { repetitions: hidden ? repetitions : 0, left: 0, top: 0 };
  }
  if (repetitions > capped) {
    warnings.push(
      `${label} has Repetitions ${String(repetitions)}; only ${String(capped)} extra copies are drawn (editor limit).`,
    );
  }
  return { repetitions: capped, left, top };
}

/** From the coordinates of the layer's copy `index` (0 for the original) to the layer's. */
export function copyOffset({ left, top }: LayerRepetitions, index: number): Matrix {
  return translation(index * left, index * top);
}

/** The children and path of the layer's copy `index` (0 for the original). */
export function layerCopy(
  layer: Layer,
  path: string,
  index: number,
  layerCopies: ScreenAssets<unknown>['layerCopies'],
): { children: readonly Item[]; copyPath: string } {
  const own = layer.props.Childrens ?? [];
  if (index === 0) return { children: own, copyPath: path };
  const copyPath = `${path}@${String(index + 1)}`;
  return { children: layerCopies.get(copyPath) ?? own, copyPath };
}
