// SimHub's GroupItem layout, quirks included; see docs/format/simhub-item-model.md (GroupItem enums
// and layout maths).
import type { GroupProps } from './dashboard';
import {
  effective,
  GROUP_ITEM_DEFAULTS,
  MARGIN_STYLE_DEFAULTS,
  PADDING_STYLE_DEFAULTS,
} from './defaults';
import type { Box, Sides, Size } from './geometry';

/**
 * Where the group puts each child, in the group's own coordinates. `children` holds each child's
 * own box, or null for a child the layout skips (hidden, a `Layer`, or without a box); the result
 * has the same order and length, with null where the input was null.
 */
export function layoutGroupChildren(
  group: GroupProps<string>,
  size: Size,
  children: readonly (Box | null)[],
  label: string,
  warnings: string[],
): (Box | null)[] {
  const positioning = effective(group, GROUP_ITEM_DEFAULTS, 'ChildsPositioning');
  const padding = groupPadding(group);
  const margin = childsMargin(group);
  switch (positioning) {
    case 0:
      return [...children];
    case 1:
      return stackVertically(group, size, padding, margin, children, label, warnings);
    case 2:
      return stackHorizontally(group, size, padding, margin, children, label, warnings);
    case 3:
      return children.map((box) => (box === null ? null : stretched(size, padding, margin)));
    default:
      warnings.push(
        `${label} has ChildsPositioning ${String(positioning)}, which SimHub does not know; its items are drawn at their own positions.`,
      );
      return [...children];
  }
}

/** Which of a child's positions the group's layout sets. A `Layer` child is never placed. */
export function positionsSetByLayout(group: GroupProps<string>): { left: boolean; top: boolean } {
  const positioning = effective(group, GROUP_ITEM_DEFAULTS, 'ChildsPositioning');
  // Across the stack, only the alignments SimHub knows other than 0 replace the child's own.
  const aligned = (key: 'ChildAlignmentHorizontal' | 'ChildAlignmentVertical') =>
    [1, 2, 3, 4].includes(effective(group, GROUP_ITEM_DEFAULTS, key));
  switch (positioning) {
    case 1:
      return { left: aligned('ChildAlignmentHorizontal'), top: true };
    case 2:
      return { left: true, top: aligned('ChildAlignmentVertical') };
    case 3:
      return { left: true, top: true };
    default:
      return { left: false, top: false };
  }
}

/** Which of a child's sizes the group's layout sets. */
export function sizesSetByLayout(group: GroupProps<string>): { width: boolean; height: boolean } {
  const positioning = effective(group, GROUP_ITEM_DEFAULTS, 'ChildsPositioning');
  const stretches = (key: 'ChildAlignmentHorizontal' | 'ChildAlignmentVertical') =>
    effective(group, GROUP_ITEM_DEFAULTS, key) === 4;
  switch (positioning) {
    case 1:
      return { width: stretches('ChildAlignmentHorizontal'), height: false };
    case 2:
      return { width: false, height: stretches('ChildAlignmentVertical') };
    case 3:
      return { width: true, height: true };
    default:
      return { width: false, height: false };
  }
}

/**
 * Along which of a child's sizes the group places it by that size, centred or against the far side:
 * changing it moves both of its sides.
 */
export function sizesThatShiftChild(group: GroupProps<string>): {
  width: boolean;
  height: boolean;
} {
  const value = (
    key: 'ChildsPositioningAlignment' | 'ChildAlignmentHorizontal' | 'ChildAlignmentVertical',
  ) => effective(group, GROUP_ITEM_DEFAULTS, key);
  // Along the stack 1 centres and 2 is the far side; across it those are 2 and 3.
  const along = [1, 2].includes(value('ChildsPositioningAlignment'));
  const across = (key: 'ChildAlignmentHorizontal' | 'ChildAlignmentVertical') =>
    [2, 3].includes(value(key));
  switch (effective(group, GROUP_ITEM_DEFAULTS, 'ChildsPositioning')) {
    case 1:
      return { width: across('ChildAlignmentHorizontal'), height: along };
    case 2:
      return { width: along, height: across('ChildAlignmentVertical') };
    default:
      return { width: false, height: false };
  }
}

function stackVertically(
  group: GroupProps<string>,
  size: Size,
  padding: Sides,
  margin: Sides,
  children: readonly (Box | null)[],
  label: string,
  warnings: string[],
): (Box | null)[] {
  const stack = sum(children, (box) => margin.top + box.height + margin.bottom);
  let next = stackStart(
    group,
    size.height,
    stack,
    padding.top,
    padding.bottom + margin.bottom,
    label,
    warnings,
  );
  const alignment = childAlignment(group, 'ChildAlignmentHorizontal', label, warnings);
  return children.map((box) => {
    if (box === null) return null;
    const top = next + margin.top;
    next += margin.top + box.height + margin.bottom;
    const across = alignAcross(
      alignment,
      { start: box.left, length: box.width },
      size.width,
      padding.left + margin.left,
      padding.right + margin.right,
    );
    return { left: across.start, top, width: across.length, height: box.height };
  });
}

function stackHorizontally(
  group: GroupProps<string>,
  size: Size,
  padding: Sides,
  margin: Sides,
  children: readonly (Box | null)[],
  label: string,
  warnings: string[],
): (Box | null)[] {
  const stack = sum(children, (box) => margin.left + box.width + margin.right);
  let next = stackStart(group, size.width, stack, padding.left, padding.right, label, warnings);
  const alignment = childAlignment(group, 'ChildAlignmentVertical', label, warnings);
  return children.map((box) => {
    if (box === null) return null;
    const left = next + margin.left;
    next += margin.left + box.width + margin.right;
    const across = alignAcross(
      alignment,
      { start: box.top, length: box.height },
      size.height,
      padding.top + margin.top,
      padding.bottom + margin.bottom,
    );
    return { left, top: across.start, width: box.width, height: across.length };
  });
}

function stretched(size: Size, padding: Sides, margin: Sides): Box {
  return {
    // SimHub adds MarginBottom here, not MarginLeft.
    left: padding.left + margin.bottom,
    top: padding.top + margin.top,
    width: size.width - padding.left - padding.right - margin.left - margin.right,
    height: size.height - padding.top - padding.bottom - margin.top - margin.bottom,
  };
}

/** Where the stack starts along its axis; `end` is what alignment 2 keeps free at the far side. */
function stackStart(
  group: GroupProps<string>,
  groupLength: number,
  stack: number,
  paddingStart: number,
  end: number,
  label: string,
  warnings: string[],
): number {
  const alignment = effective(group, GROUP_ITEM_DEFAULTS, 'ChildsPositioningAlignment');
  switch (alignment) {
    case 0:
      return paddingStart;
    case 1:
      return (groupLength - stack) / 2;
    case 2:
      return groupLength - stack - end;
    default:
      warnings.push(
        `${label} has ChildsPositioningAlignment ${String(alignment)}, which SimHub does not know; like SimHub, its items are stacked from 0.`,
      );
      return 0;
  }
}

function childAlignment(
  group: GroupProps<string>,
  key: 'ChildAlignmentHorizontal' | 'ChildAlignmentVertical',
  label: string,
  warnings: string[],
): number {
  const alignment = effective(group, GROUP_ITEM_DEFAULTS, key);
  if (!Number.isInteger(alignment) || alignment < 0 || alignment > 4) {
    warnings.push(
      `${label} has ${key} ${String(alignment)}, which SimHub does not know; its items keep their own position across the stack.`,
    );
  }
  return alignment;
}

interface Span {
  start: number;
  length: number;
}

/** A child's span across the stack; `before`/`after` are the padding plus margin on each side. */
function alignAcross(
  alignment: number,
  own: Span,
  groupLength: number,
  before: number,
  after: number,
): Span {
  switch (alignment) {
    case 1:
      return { start: before, length: own.length };
    case 2:
      return { start: groupLength / 2 - own.length / 2, length: own.length };
    case 3:
      return { start: groupLength - own.length - after, length: own.length };
    case 4:
      return { start: before, length: groupLength - before - after };
    default:
      return own;
  }
}

function sum(children: readonly (Box | null)[], size: (box: Box) => number): number {
  return children.reduce((total, box) => (box === null ? total : total + size(box)), 0);
}

/** `GroupPadding`, its omitted sides 0. */
export function groupPadding(group: GroupProps<string>): Sides {
  const padding = group.GroupPadding ?? {};
  return {
    left: effective(padding, PADDING_STYLE_DEFAULTS, 'PaddingLeft'),
    top: effective(padding, PADDING_STYLE_DEFAULTS, 'PaddingTop'),
    right: effective(padding, PADDING_STYLE_DEFAULTS, 'PaddingRight'),
    bottom: effective(padding, PADDING_STYLE_DEFAULTS, 'PaddingBottom'),
  };
}

function childsMargin(group: GroupProps<string>): Sides {
  const margin = group.ChildsMargin ?? {};
  return {
    left: effective(margin, MARGIN_STYLE_DEFAULTS, 'MarginLeft'),
    top: effective(margin, MARGIN_STYLE_DEFAULTS, 'MarginTop'),
    right: effective(margin, MARGIN_STYLE_DEFAULTS, 'MarginRight'),
    bottom: effective(margin, MARGIN_STYLE_DEFAULTS, 'MarginBottom'),
  };
}
