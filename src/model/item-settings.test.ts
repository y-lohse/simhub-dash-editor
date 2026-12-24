import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { INVALID_VALUES, type Item } from './dashboard';
import { serializeDjson } from './export-djson';
import { settingDefault, settingState, withoutSetting, withSetting } from './item-settings';
import { parseDjson } from './parse-djson';

const TYPE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.';

function read(kind: string, rest: object): Item {
  const file = { Screens: [{ Items: [{ $type: `${TYPE}${kind}, SimHub.Plugins`, ...rest }] }] };
  const parsed = parseDjson(strToU8(JSON.stringify(file)), 'test.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const item = parsed.value.Screens?.[0]?.Items?.[0];
  if (item === undefined) throw new Error('no item');
  return item;
}

/** The item's keys and values as export writes them, without `$type`. */
function written(item: Item): string {
  const text = serializeDjson({ Screens: [{ Items: [item] }] });
  return text
    .replace(/\s*\n\s*/g, '')
    .replace(/": /g, '":')
    .replace(/^.*"\$type":"[^"]*",?/, '{')
    .replace(/\]\}\]\}$/, '');
}

const json = (value: object) => JSON.stringify(value);

describe('writing a setting', () => {
  it('changes only that key and keeps undeclared keys and key order', () => {
    const item = read('TextItem', { Mystery: { z: 1, a: 2 }, Left: 1, Text: 'x', Other: null });
    const next = withSetting(item, 'Left', 7);
    expect(written(next)).toBe(json({ Mystery: { z: 1, a: 2 }, Left: 7, Text: 'x', Other: null }));
    expect(written(item)).toContain('"Left":1');
  });

  it('adds a new key at the end, in a sub-object made for it too', () => {
    const item = read('TextItem', { Left: 1, Text: 'x' });
    const next = withSetting(withSetting(item, 'Top', 2), 'BorderStyle.BorderTop', 3);
    expect(written(next)).toBe(json({ Left: 1, Text: 'x', Top: 2, BorderStyle: { BorderTop: 3 } }));
  });

  it('keeps the other keys of a sub-object, also undeclared ones', () => {
    const item = read('TextItem', { BorderStyle: { Odd: 1, BorderTop: 1 }, Left: 1 });
    expect(written(withSetting(item, 'BorderStyle.BorderTop', 4))).toBe(
      json({ BorderStyle: { Odd: 1, BorderTop: 4 }, Left: 1 }),
    );
  });

  it('returns the item itself for the value it already has', () => {
    const item = read('TextItem', { Left: 1 });
    expect(withSetting(item, 'Left', 1)).toBe(item);
    expect(withoutSetting(item, 'Top')).toBe(item);
  });

  it('replaces a wrongly typed value where the file had it, and forgets it', () => {
    const item = read('TextItem', { Left: 1, Opacity: 'half', Text: 'x' });
    expect(settingState(item, 'Opacity')).toEqual({ state: 'invalid', value: 'half' });
    const next = withSetting(item, 'Opacity', 50);
    expect(written(next)).toBe(json({ Left: 1, Opacity: 50, Text: 'x' }));
    expect(Reflect.get(next.props, INVALID_VALUES)).toEqual([]);
    expect(written(withoutSetting(next, 'Opacity'))).toBe(json({ Left: 1, Text: 'x' }));
  });

  it('replaces a wrongly typed sub-object', () => {
    const item = read('TextItem', { BorderStyle: 5, Left: 1 });
    expect(settingState(item, 'BorderStyle.BorderTop').state).toBe('invalid');
    expect(written(withSetting(item, 'BorderStyle.BorderTop', 2))).toBe(
      json({ BorderStyle: { BorderTop: 2 }, Left: 1 }),
    );
  });
});

describe('removing a setting', () => {
  it('removes only that key', () => {
    const item = read('TextItem', {
      Left: 1,
      Opacity: 3,
      Odd: 2,
      BorderStyle: { BorderTop: 1, X: 1 },
    });
    const next = withoutSetting(withoutSetting(item, 'Opacity'), 'BorderStyle.BorderTop');
    expect(written(next)).toBe(json({ Left: 1, Odd: 2, BorderStyle: { X: 1 } }));
  });

  it('removes a BorderStyle it empties', () => {
    const item = read('TextItem', { Left: 1, BorderStyle: { BorderTop: 1 } });
    expect(written(withoutSetting(item, 'BorderStyle.BorderTop'))).toBe(json({ Left: 1 }));
  });

  it('removes a wrongly typed value from the export', () => {
    const item = read('TextItem', { Left: 1, Opacity: 'half', Text: 'x' });
    expect(written(withoutSetting(item, 'Opacity'))).toBe(json({ Left: 1, Text: 'x' }));
  });

  it('keeps a wrongly typed value that followed the removed key in its place', () => {
    const item = read('TextItem', { Left: 1, Rotation: 2, Opacity: 'half', Text: 'x' });
    expect(written(withoutSetting(item, 'Rotation'))).toBe(
      json({ Left: 1, Opacity: 'half', Text: 'x' }),
    );
  });
});

describe('defaults', () => {
  it('are those of the item type and of its sub-objects, else unknown', () => {
    expect(settingDefault('TextItem', 'BackgroundColor')).toBe('#00FFFFFF');
    expect(settingDefault('TextItem', 'FontSize')).toBe(20);
    expect(settingDefault('Layer', 'Opacity')).toBe(100);
    expect(settingDefault('Layer', 'BackgroundColor')).toBeUndefined();
    expect(settingDefault('RectangleItem', 'BorderStyle.BorderColor')).toBe('#FFFFFFFF');
    expect(settingDefault('RectangleItem', 'Left')).toBeUndefined();
    expect(settingDefault('RectangleItem', 'Visible')).toBeUndefined();
    expect(settingDefault('Opaque', 'Opacity')).toBeUndefined();
  });
});
