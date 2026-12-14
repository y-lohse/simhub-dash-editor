import { describe, expect, it } from 'vitest';
import type {
  Dashboard,
  Item,
  JsonObject,
  LayerProps,
  RectangleItemProps,
  Screen,
} from '../model/dashboard';
import { rotationAboutCentre } from './geometry';
import { recordingContext, type DrawCall } from './recording-context';
import { baseSize, renderScreen } from './render-screen';

const base = { width: 200, height: 100 };
const dashboard: Dashboard = { BaseWidth: 200, BaseHeight: 100, BackgroundColor: '#FF000000' };

function rectangle(name: string, props: Partial<RectangleItemProps> = {}): Item {
  return {
    kind: 'RectangleItem',
    props: {
      $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins',
      Name: name,
      Visible: true,
      Left: 10,
      Top: 20,
      Width: 30,
      Height: 40,
      ...props,
    },
  };
}

function layer(name: string, childrens: Item[], props: Partial<LayerProps> = {}): Item {
  return {
    kind: 'Layer',
    props: {
      $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.Layer, SimHub.Plugins',
      Name: name,
      Visible: true,
      Childrens: childrens,
      ...props,
    },
  };
}

function opaque(props: JsonObject): Item {
  return { kind: 'Opaque', props };
}

function render(items: Item[], screen: Screen = { BackgroundColor: '#FF000000' }) {
  const { ctx, calls } = recordingContext();
  const result = renderScreen(ctx, base, dashboard, { ...screen, Items: items });
  return { calls, warnings: result.warnings };
}

const outlines = (calls: DrawCall[]) => calls.filter((call) => call.op === 'strokeRect');
const labels = (calls: DrawCall[]) =>
  calls.filter((call) => call.op === 'fillText').map((call) => call.args[0]);

describe('renderScreen', () => {
  it('clears, then paints the dashboard background, then the screen background', () => {
    const { calls, warnings } = render([], { BackgroundColor: '#80FF0000' });
    expect(calls.map((call) => [call.op, call.fillStyle, ...call.args])).toEqual([
      ['clearRect', '#000000', 0, 0, 200, 100],
      ['fillRect', 'rgba(0, 0, 0, 1)', 0, 0, 200, 100],
      ['fillRect', `rgba(255, 0, 0, ${String(128 / 255)})`, 0, 0, 200, 100],
    ]);
    expect(warnings).toEqual([]);
  });

  it('warns about a missing or invalid background colour and paints none', () => {
    const { ctx, calls } = recordingContext();
    const result = renderScreen(
      ctx,
      base,
      { BaseWidth: 200, BaseHeight: 100 },
      {
        BackgroundColor: 'red',
        Items: [],
      },
    );
    expect(calls.filter((call) => call.op === 'fillRect')).toEqual([]);
    expect(result.warnings).toEqual([
      'The dashboard has no BackgroundColor; none is painted.',
      'The screen has an invalid BackgroundColor "red"; none is painted.',
    ]);
  });

  it('warns that a screen background image is not drawn', () => {
    const screen: Screen & { Background: string } = {
      BackgroundColor: '#FF000000',
      Background: 'matrix1',
    };
    expect(render([], screen).warnings).toEqual([
      'The screen\'s background image "matrix1" (Background) is not drawn yet.',
    ]);
  });

  it('draws items in file order, later items on top, as labelled placeholders', () => {
    const { calls } = render([
      rectangle('back', { Left: 0, Top: 0, Width: 200, Height: 100 }),
      rectangle('front', { Left: 10, Top: 20, Width: 30, Height: 40 }),
    ]);
    expect(outlines(calls).map((call) => call.args)).toEqual([
      [0.5, 0.5, 199, 99],
      [10.5, 20.5, 29, 39],
    ]);
    expect(labels(calls)).toEqual(['RectangleItem', 'RectangleItem']);
  });

  it('skips items with Visible false, including whole layers', () => {
    const { calls, warnings } = render([
      rectangle('hidden', { Visible: false }),
      layer('hidden layer', [rectangle('child')], { Visible: false }),
    ]);
    expect(outlines(calls)).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it('draws an item without Visible and warns, since the default is unknown', () => {
    const { calls, warnings } = render([rectangle('no visible', { Visible: undefined })]);
    expect(outlines(calls)).toHaveLength(1);
    expect(warnings).toEqual([
      'RectangleItem "no visible" has no Visible; it is drawn as visible.',
    ]);
  });

  it('applies Opacity as a percentage, 100 when absent, clamped to 0–100', () => {
    const { calls } = render([
      rectangle('default'),
      rectangle('half', { Opacity: 50 }),
      rectangle('over', { Opacity: 150 }),
      rectangle('under', { Opacity: -20 }),
    ]);
    expect(outlines(calls).map((call) => call.globalAlpha)).toEqual([1, 0.5, 1, 0]);
  });

  it('rotates about the item centre, and only when Rotation is not 0', () => {
    const { calls } = render([
      rectangle('turned', { Rotation: 90 }),
      rectangle('straight', { Rotation: 0 }),
      rectangle('absent'),
    ]);
    expect(outlines(calls).map((call) => call.transforms)).toEqual([
      [rotationAboutCentre({ left: 10, top: 20, width: 30, height: 40 }, 90)],
      [],
      [],
    ]);
  });

  it('restores the state after each item', () => {
    const { calls } = render([rectangle('a', { Opacity: 50, Rotation: 45 }), rectangle('b')]);
    const [, second] = outlines(calls);
    expect(second?.globalAlpha).toBe(1);
    expect(second?.transforms).toEqual([]);
  });

  it('does not draw an item lacking box keys, and says which', () => {
    const { calls, warnings } = render([
      rectangle('no box', { Left: undefined, Height: undefined }),
    ]);
    expect(outlines(calls)).toEqual([]);
    expect(warnings).toEqual(['RectangleItem "no box" is not drawn: it has no Left, Height.']);
  });

  it("draws a layer's placeholder over its children's extent, nested layers included", () => {
    const { calls } = render([
      layer('outer', [
        rectangle('a', { Left: 10, Top: 20, Width: 30, Height: 40 }),
        layer('inner', [rectangle('b', { Left: 100, Top: 5, Width: 50, Height: 10 })]),
      ]),
      layer('empty', []),
    ]);
    expect(outlines(calls).map((call) => call.args)).toEqual([[10.5, 5.5, 139, 54]]);
    expect(labels(calls)).toEqual(['Layer']);
  });

  it("applies a layer's opacity to its placeholder and warns that its rotation is not applied", () => {
    const { calls, warnings } = render([
      layer('turned', [rectangle('a')], { Opacity: 40, Rotation: 30 }),
    ]);
    expect(outlines(calls).map((call) => [call.globalAlpha, call.transforms])).toEqual([[0.4, []]]);
    expect(warnings).toEqual(['Layer "turned": Rotation is not applied yet (a layer has no box).']);
  });

  it('draws an item of a type the model does not know as a placeholder named after its $type', () => {
    const dialGauge = {
      $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.DialGaugeItem, SimHub.Plugins',
      Visible: true,
      Left: 1,
      Top: 2,
      Width: 3,
      Height: 4,
    };
    const { calls, warnings } = render([
      opaque(dialGauge),
      opaque({ ...dialGauge, Visible: false }),
      opaque({
        $type: 'Some.Other.Type, Somewhere',
        Visible: true,
        Left: 1,
        Top: 2,
        Width: 3,
        Height: 4,
      }),
      opaque({ Visible: true, Left: '1', Top: 2, Width: 3, Height: 4 }),
    ]);
    expect(labels(calls)).toEqual(['DialGaugeItem', 'Some.Other.Type, Somewhere']);
    expect(warnings).toEqual(['Item without $type (unnamed) is not drawn: it has no Left.']);
  });
});

describe('baseSize', () => {
  it('is the base resolution', () => {
    expect(baseSize({ BaseWidth: 1024, BaseHeight: 768 })).toEqual({ width: 1024, height: 768 });
  });

  it('is null when missing or not positive', () => {
    expect(baseSize({ BaseWidth: 1024 })).toBeNull();
    expect(baseSize({ BaseWidth: 0, BaseHeight: 768 })).toBeNull();
  });
});
