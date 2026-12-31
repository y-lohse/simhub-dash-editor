import { expect, it } from 'vitest';
import type { Item } from '../model/dashboard';
import { positionMarker } from './position-hint';

const box = { Name: 'Speed', Left: 0, Top: 0, Width: 30, Height: 20 };
const rectangle = (props: Record<string, unknown>): Item => ({
  kind: 'RectangleItem',
  props: {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins',
    ...box,
    ...props,
  },
});
const group = (Childrens: Item[], props: Record<string, unknown> = {}): Item => ({
  kind: 'GroupItem',
  props: {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GroupItem, SimHub.Plugins',
    ...box,
    Name: 'Stack',
    Childrens,
    ...props,
  },
});
const layer = (...Childrens: Item[]): Item => ({
  kind: 'Layer',
  props: {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.Layer, SimHub.Plugins',
    Childrens,
  },
});
const widget: Item = {
  kind: 'WidgetItem',
  props: {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.WidgetItem, SimHub.Plugins',
    ...box,
    AutoSize: true,
  },
};
const formula = { kind: 'Formula', props: { Mode: 2, Formula: { Expression: '1' } } };
const bound = (...keys: string[]) =>
  rectangle({ Bindings: Object.fromEntries(keys.map((key) => [key, formula])) });
const locked = rectangle({ IsFreezed: true });
const hint = (item: Item, live = true) => positionMarker([item], '0', live)?.hint;

it('distinguishes a lock inside a group from one that stops the whole layer', () => {
  expect(hint(locked)).toEqual(['“Speed” cannot be moved: it is locked.']);
  expect(
    positionMarker(
      [group([locked, rectangle({ Name: 'Gear', IsFreezed: true }), bound('Left')])],
      '0',
      true,
    ),
  ).toEqual({
    glyph: '⊘ƒ',
    hint: [
      '2 items in this group cannot be moved separately: they are locked.',
      '“Speed” in this group: a formula sets its Left, but it still moves with the group.',
    ],
  });
  expect(hint(group([locked]))).toEqual([
    '“Speed” in this group cannot be moved separately: it is locked.',
  ]);
  expect(hint(layer(locked))).toEqual([
    '“Speed” in this layer is locked, so the layer cannot be moved or resized.',
  ]);
});

it('counts items with the same reason, including through layers', () => {
  expect(hint(widget)).toEqual(['“Speed” keeps its size: it sizes itself to its content.']);
  expect(hint(group([widget]))).toEqual([
    '“Speed” in this group keeps its size: it sizes itself to its content.',
  ]);
  expect(hint(group([widget, layer(widget, widget)]))).toEqual([
    '3 items in this group keep their size: they size themselves to their content.',
  ]);
  expect(hint(layer(widget))).toEqual([
    '“Speed” in this layer sizes itself to its content, so the layer cannot be resized.',
  ]);
  expect(hint(layer(widget, widget))).toEqual([
    '2 items in this layer size themselves to their content, so the layer cannot be resized.',
  ]);
});

it('distinguishes a position within a group from a direction blocked for a layer', () => {
  const left = bound('Left');
  expect(hint(left)).toEqual(['“Speed” cannot move sideways: a formula sets Left.']);
  expect(hint(group([left]))).toEqual([
    '“Speed” in this group: a formula sets its Left, but it still moves with the group.',
  ]);
  expect(hint(layer(left, bound('Top'), left))).toEqual([
    '2 items in this layer: formulas set Left, so the layer cannot move sideways.',
    '“Speed” in this layer: a formula sets Top, so the layer cannot move up or down.',
  ]);
  expect(hint(bound('Left', 'Top'))).toEqual(['“Speed” cannot move: formulas set Left and Top.']);
});

it('names the sizes a formula controls separately from the angle', () => {
  const item = bound('Width', 'Rotation');
  expect(hint(item)).toEqual([
    '“Speed” keeps its Width when resized: a formula sets it.',
    '“Speed” cannot be turned: a formula sets Rotation.',
  ]);
  expect(hint(group([item]))).toEqual([
    '“Speed” in this group keeps its Width when resized: a formula sets it.',
    '“Speed” in this group: a formula sets its Rotation, but it still turns with the group.',
  ]);
  expect(hint(layer(item))).toEqual([
    '“Speed” in this layer keeps its Width when resized: a formula sets it.',
    '“Speed” in this layer cannot be turned: a formula sets Rotation.',
  ]);
});

it('explains static edits without suggesting they replace formulas', () => {
  const item = bound('Top', 'Height', 'Rotation');
  expect(hint(item, false)).toEqual([
    '“Speed”: moving changes the stored Top, not the formula.',
    '“Speed”: resizing changes the stored Height, not the formula.',
    '“Speed”: turning changes the stored Rotation, not the formula.',
  ]);
  expect(hint(group([bound('Left')]), false)).toEqual([
    '“Speed” in this group: moving the item changes the stored Left, not the formula.',
  ]);
  expect(hint(layer(bound('Rotation'), bound('Rotation')), false)).toEqual([
    '2 items in this layer: turning the items changes the stored Rotation, not the formulas.',
  ]);
  expect(hint(layer(bound('Width')), false)).toEqual([
    '“Speed” in this layer: resizing the item changes the stored Width, not the formula.',
  ]);
});

it('names missing numbers and when they stop a layer', () => {
  const missing: Item = { kind: 'Opaque', props: { Name: 'Speed' } };
  const short: Item = { kind: 'Opaque', props: { Name: 'Speed', Left: 1, Top: 2, Width: 3 } };
  expect(hint(missing)).toEqual([
    '“Speed” cannot be moved or resized: the file lacks a numeric Left or Top.',
  ]);
  expect(hint(group([missing]))).toEqual([
    '“Speed” in this group cannot be moved or resized separately: the file lacks a numeric Left or Top.',
  ]);
  expect(hint(layer(missing))).toEqual([
    '“Speed” in this layer: the file lacks a numeric Left or Top, so the layer cannot be moved or resized.',
  ]);
  expect(hint(short)).toEqual(['“Speed” keeps its Height: the file gives no number for it.']);
  expect(hint(group([short]))).toEqual([
    '“Speed” in this group keeps its Height: the file gives no number for it.',
  ]);
  expect(hint(layer(short))).toEqual([
    '“Speed” in this layer keeps its Height: the file gives no number for it.',
  ]);
});

it('explains placement, stretching and alignment for the child and its group', () => {
  const stack = group([rectangle({})], {
    ChildsPositioning: 1,
    ChildAlignmentHorizontal: 4,
    ChildsPositioningAlignment: 1,
  });
  expect(positionMarker([stack], '0.0', true)?.hint).toEqual([
    '“Speed” cannot move: the group “Stack” sets Left and Top.',
    '“Speed” cannot change Width when resized: the group “Stack” stretches it.',
    '“Speed” cannot change Height when resized: the group “Stack” uses Height to position it.',
  ]);
  expect(hint(stack)).toEqual([
    '“Speed” in this group cannot move separately: the group sets Left and Top.',
    '“Speed” in this group cannot change Width when resized: the group stretches it.',
    '“Speed” in this group cannot change Height when resized: the group uses Height to position it.',
  ]);
});
