import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Item, JsonValue } from './dashboard';
import {
  middleAdded,
  startingScale,
  withColourScale,
  withoutColourScale,
  withScaleSettings,
} from './edit-colour-scale';
import { serializeDjson } from './export-djson';
import { parseDjson } from './parse-djson';

const RECTANGLE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins';

// As a public dashboard writes it (docs/format/simhub-item-model.md, "Colour scale").
const PUBLIC = {
  Formula: { Expression: '[TyreTemperatureFrontLeft]' },
  StartColor: '#FF0000FF',
  EnableMiddleColor: true,
  MiddleColor: '#FF00FF00',
  MiddleColorValue: 80,
  EndColor: '#FFFF0000',
  StartColorValue: 50,
  EndColorValue: 110,
  Mode: 4,
  TargetPropertyName: 'BackgroundColor',
};

const SCALE = {
  StartColor: '#FF0000FF',
  EnableMiddleColor: true,
  MiddleColor: '#FF00FF00',
  MiddleColorValue: 80,
  EndColor: '#FFFF0000',
  StartColorValue: 50,
  EndColorValue: 110,
};

function djson(binding: JsonValue): string {
  return JSON.stringify({
    Screens: [{ Items: [{ $type: RECTANGLE, Bindings: { BackgroundColor: binding }, Name: 'r' }] }],
  });
}

function open(binding: JsonValue): Item {
  const result = parseDjson(strToU8(djson(binding)), 'Dash.djson');
  const item = result.ok ? result.value.Screens?.[0]?.Items?.[0] : undefined;
  if (item === undefined) throw new Error('no item');
  return item;
}

function written(item: Item): string {
  return serializeDjson({ Screens: [{ Items: [item] }] });
}

describe('switching to a colour scale and back', () => {
  it('writes the keys of public dashboards, in their order', () => {
    const item = open({
      Formula: PUBLIC.Formula,
      Mode: 2,
      TargetPropertyName: 'BackgroundColor',
    });
    expect(written(withColourScale(item, 'BackgroundColor', SCALE))).toBe(djson(PUBLIC));
  });

  it('removes only the scale keys on the way back', () => {
    const item = open({ ...PUBLIC, Extra: { kept: 1 } });
    expect(written(withoutColourScale(item, 'BackgroundColor'))).toBe(
      djson({
        Formula: PUBLIC.Formula,
        Mode: 2,
        TargetPropertyName: 'BackgroundColor',
        Extra: { kept: 1 },
      }),
    );
  });

  it('keeps the other keys of the formula', () => {
    const formula = { Expression: '[Rpms]', PreExpression: 'kept', Other: true };
    const item = open({ Formula: formula, Mode: 2 });
    const scaled = withColourScale(item, 'BackgroundColor', SCALE);
    const back = withoutColourScale(scaled, 'BackgroundColor');
    expect(written(back)).toBe(djson({ Formula: formula, Mode: 2 }));
  });

  it('forgets a scale value that could not be read, so that export does not bring it back', () => {
    const item = open({ ...PUBLIC, StartColorValue: 'cold' });
    expect(written(item)).toBe(djson({ ...PUBLIC, StartColorValue: 'cold' }));
    expect(written(withoutColourScale(item, 'BackgroundColor'))).toBe(
      djson({ Formula: PUBLIC.Formula, Mode: 2, TargetPropertyName: 'BackgroundColor' }),
    );
  });

  it('does nothing without a formula to switch', () => {
    const item = open({ Mode: 7 });
    expect(withColourScale(item, 'BackgroundColor', SCALE)).toBe(item);
    expect(withoutColourScale(item, 'BackgroundColor')).toBe(item);
    expect(withScaleSettings(item, 'BackgroundColor', { EndColorValue: 1 })).toBe(item);
  });
});

describe('changing a scale', () => {
  it('writes a value in place', () => {
    const item = open(PUBLIC);
    const changed = withScaleSettings(item, 'BackgroundColor', { StartColorValue: -2.5 });
    expect(written(changed)).toBe(djson({ ...PUBLIC, StartColorValue: -2.5 }));
  });

  it('adds a key the file does not have before Mode', () => {
    const item = open({ Formula: PUBLIC.Formula, Mode: 4, Extra: 1 });
    const changed = withScaleSettings(item, 'BackgroundColor', { EndColorValue: 3 });
    expect(written(changed)).toBe(
      djson({ Formula: PUBLIC.Formula, EndColorValue: 3, Mode: 4, Extra: 1 }),
    );
  });

  it('leaves the item as it is when nothing changes', () => {
    const item = open(PUBLIC);
    expect(withScaleSettings(item, 'BackgroundColor', { EndColorValue: 110 })).toBe(item);
  });
});

describe('a new scale', () => {
  const range = (current: number | null) => {
    const { StartColorValue, MiddleColorValue, EndColorValue } = startingScale(current);
    return [StartColorValue, MiddleColorValue, EndColorValue];
  };

  it('holds the current result', () => {
    expect(range(null)).toEqual([0, 50, 100]);
    expect(range(0)).toEqual([0, 50, 100]);
    expect(range(0.4)).toEqual([0, 0.5, 1]);
    expect(range(85)).toEqual([0, 50, 100]);
    expect(range(100)).toEqual([0, 50, 100]);
    expect(range(7200)).toEqual([0, 5000, 10000]);
    expect(range(-0.3)).toEqual([-0.5, 0, 0.5]);
  });

  it('has two colours, and the middle ones written', () => {
    expect(startingScale(null)).toMatchObject({
      StartColor: '#FF0000FF',
      EnableMiddleColor: false,
      MiddleColor: '#FF00FF00',
      EndColor: '#FFFF0000',
    });
  });
});

describe('turning the middle on', () => {
  const props = { Mode: 4 as const, StartColorValue: 0, EndColorValue: 100 };

  it('keeps a middle that fits, also of reversed values', () => {
    const middle = { MiddleColor: '#FF123456', MiddleColorValue: 30 };
    expect(middleAdded({ ...props, ...middle })).toEqual({ EnableMiddleColor: true });
    expect(middleAdded({ ...props, StartColorValue: 100, EndColorValue: 0, ...middle })).toEqual({
      EnableMiddleColor: true,
    });
  });

  it('puts one outside the values halfway, and replaces what is no colour', () => {
    expect(middleAdded({ ...props, MiddleColor: 'x', MiddleColorValue: 200 })).toEqual({
      EnableMiddleColor: true,
      MiddleColor: '#FF00FF00',
      MiddleColorValue: 50,
    });
  });
});
