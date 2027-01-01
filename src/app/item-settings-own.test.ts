// What the settings of ellipses, images, gradients and linear gauges write, against
// docs/format/simhub-item-model.md ("Seen in SimHub", "Drawing").
import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Item } from '../model/dashboard';
import { withImageSize } from '../model/image-size';
import { serializeDjson } from '../model/export-djson';
import { withSetting } from '../model/item-settings';
import { parseDjson } from '../model/parse-djson';
import { SETTINGS, type Setting } from './setting-table';

function read(kind: string, rest: object): Item {
  const $type = `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${kind}, SimHub.Plugins`;
  const file = { Screens: [{ Items: [{ $type, ...rest }] }] };
  const parsed = parseDjson(strToU8(JSON.stringify(file)), 'test.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const item = parsed.value.Screens?.[0]?.Items?.[0];
  if (item === undefined) throw new Error('no item');
  return item;
}

const written = (item: Item) =>
  serializeDjson({ Screens: [{ Items: [item] }] }).replace(/\s*\n\s*|(?<=":) /g, '');

/** What a row's control can write. */
function writes(setting: Setting): unknown {
  switch (setting.control) {
    case 'choice':
      return setting.options.map((option) => option.value);
    case 'number':
      return { min: setting.min, integer: setting.integer };
    default:
      return setting.control;
  }
}

const own = (kind: Item['kind']) =>
  Object.fromEntries(
    SETTINGS.filter((setting) => setting.section === 'own' && setting.kinds.includes(kind)).map(
      (setting) => [setting.key, writes(setting)],
    ),
  );

const any = { min: -Infinity, integer: false };
const positive = { min: 0, integer: false };

describe('the settings of a type', () => {
  it('each write what SimHub reads', () => {
    expect(own('RectangleItem')).toEqual({});
    expect(own('EllipseItem')).toEqual({
      FillColor: 'colour',
      EllipseColor: 'colour',
      EllipseThickness: positive,
      EllipseBackgroundImage: 'image',
    });
    expect(own('ImageItem')).toEqual({
      Image: 'image',
      AutoSize: 'switch',
      AutoSizeScale: positive,
    });
    expect(own('GradientItem')).toEqual({ Color: 'gradient' });
    // PAW is not offered.
    expect(own('LinearGaugeItem')).toEqual({
      Value: any,
      Minimum: any,
      Maximum: any,
      GaugeColor: 'colour',
      AlternateGaugeColor: 'colour',
      UseAlternateStyle: 'switch',
      GaugeOrientation: [0, 1],
      GaugeAlignment: [0, 1, 2],
      Steps: { min: 0, integer: true },
      GaugeImage: 'image',
      BackgroundImage: 'image',
    });
    // The arcs SimHub saves (ValueSweep and the like) are not offered.
    expect(own('ArcGaugeItem')).toEqual({
      Value: any,
      SweepMinValue: any,
      SweepMaxValue: any,
      SweepColor: 'colour',
      SweepBackgroundColor: 'colour',
      ArcThickness: positive,
      SweepStartAngle: any,
      SweepAngle: { min: -360, integer: false },
      SweepAngleCounterClockWise: [false, true],
      SweepRangeSteps: positive,
      UseEllipse: 'switch',
      CompleteCircleEnabled: 'switch',
      CompleteCircleColor: 'colour',
    });
  });

  it('write what SimHub reads for a button', () => {
    expect(own('ButtonItem')).toMatchObject({
      TriggerSimHubInputName: 'text',
      TriggerControlMapperRoleName: 'text',
      IsEnabled: 'switch',
      ButtonStyle: [0, 1],
      PressedOpacity: { min: 0, integer: true },
      DisabledOpacity: { min: 0, integer: true },
      Image: 'image',
      PressedImage: 'image',
      AutoSize: 'switch',
      AutoSizeScale: positive,
      ChildsPositioning: [0, 1, 2, 3],
    });
  });

  it('leaves the saved arcs and the other keys of an arc gauge alone', () => {
    const rest = { Value: 1, ValueSweep: 3.6, BackgroundStartAngle: 3.6, Odd: true };
    const gauge = read('ArcGaugeItem', rest);
    expect(written(withSetting(gauge, 'Value', 50))).toBe(
      written(read('ArcGaugeItem', { ...rest, Value: 50 })),
    );
  });

  it('leaves PAW and the other keys of a gauge alone', () => {
    const rest = { PAW: 12, Value: 1, Odd: true, Width: 100 };
    const gauge = read('LinearGaugeItem', rest);
    expect(written(withSetting(withSetting(gauge, 'Value', 5), 'Width', 50))).toBe(
      written(read('LinearGaugeItem', { ...rest, Value: 5, Width: 50 })),
    );
  });
});

describe('automatic size', () => {
  const images = [{ Name: 'arrow', Width: 85, Height: 42 }, { Name: 'bare' }];
  const rest = { Image: 'arrow', Width: 120, Height: 120 };

  it('writes the box SimHub writes: the described size times the scale', () => {
    const on = read('ImageItem', { ...rest, AutoSize: true, AutoSizeScale: 2 });
    expect(written(withImageSize(on, images))).toBe(
      written(
        read('ImageItem', { ...rest, Width: 170, Height: 84, AutoSize: true, AutoSizeScale: 2 }),
      ),
    );
  });

  it('leaves AutoSizeScale out at 1', () => {
    const on = read('ImageItem', { ...rest, AutoSize: true, AutoSizeScale: 1 });
    expect(written(withImageSize(on, images))).toBe(
      written(read('ImageItem', { Image: 'arrow', Width: 85, Height: 42, AutoSize: true })),
    );
  });

  it('keeps the box when off, and without a described size', () => {
    for (const item of [
      read('ImageItem', { ...rest, AutoSize: false, AutoSizeScale: 2 }),
      read('ImageItem', { ...rest, Image: 'bare', AutoSize: true }),
      read('ImageItem', { ...rest, Image: 'gone', AutoSize: true }),
    ]) {
      expect(withImageSize(item, images)).toBe(item);
    }
  });
});
