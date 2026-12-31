// What the text settings write, against docs/format/simhub-item-model.md ("TextItem layout",
// "Defaults of omitted keys") and docs/format/package.md ("Fonts").
import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Item, TextItem } from '../model/dashboard';
import { serializeDjson } from '../model/export-djson';
import { settingDefault, withoutSetting, withSetting } from '../model/item-settings';
import { parseDjson } from '../model/parse-djson';
import { hasWeight, resolveFont } from '../renderer/font-resolution';
import { fieldValue } from './field-value';
import { SETTINGS, type Setting } from './setting-table';

function read(rest: object): TextItem {
  const $type = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins';
  const file = { Screens: [{ Items: [{ $type, ...rest }] }] };
  const parsed = parseDjson(strToU8(JSON.stringify(file)), 'test.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const item = parsed.value.Screens?.[0]?.Items?.[0];
  if (item?.kind !== 'TextItem') throw new Error('no text item');
  return item;
}

const written = (item: Item) =>
  serializeDjson({ Screens: [{ Items: [item] }] }).replace(/\s*\n\s*|(?<=":) /g, '');

const own = SETTINGS.filter(
  (setting) =>
    (setting.section === 'own' || setting.section === 'typography') &&
    setting.kinds.includes('TextItem'),
);

function row(key: Setting['key']): Setting {
  const found = own.find((setting) => setting.key === key);
  if (found === undefined) throw new Error(`no row ${key}`);
  return found;
}

/** What a row's list or number field can write. */
function writes(key: Setting['key']): unknown {
  const setting = row(key);
  switch (setting.control) {
    case 'choice':
    case 'weight':
      return setting.options.map((option) => option.value);
    case 'number':
      return { min: setting.min, integer: setting.integer };
    default:
      return setting.control;
  }
}

describe('the text settings', () => {
  it('are offered to texts only, each writing the type SimHub reads', () => {
    expect(own.every((setting) => setting.kinds.join() === 'TextItem')).toBe(true);
    expect(Object.fromEntries(own.map(({ key }) => [key, writes(key)]))).toEqual({
      Text: 'lines',
      TextColor: 'colour',
      Font: 'font',
      FontSize: { min: 1, integer: false },
      FontWeight: [
        'Thin',
        'ExtraLight',
        'Light',
        'Normal',
        'Medium',
        'SemiBold',
        'Bold',
        'ExtraBold',
        'Black',
        'ExtraBlack',
      ],
      FontStyle: ['Normal', 'Italic', 'Oblique'],
      // WPF's enums, written as numbers.
      HorizontalAlignment: [0, 1, 2],
      VerticalAlignment: [0, 1, 2],
      TextWrapping: [1, 2, 0],
      'TextPadding.PaddingTop': { min: 0, integer: true },
      'TextPadding.PaddingRight': { min: 0, integer: true },
      'TextPadding.PaddingBottom': { min: 0, integer: true },
      'TextPadding.PaddingLeft': { min: 0, integer: true },
      ShadowDepth: { min: 0, integer: true },
      ShadowBlur: { min: 0, integer: true },
      ShadowColor: 'colour',
      ShadowDirection: { min: -Infinity, integer: false },
      UseMonospacedText: 'switch',
      CharWidth: { min: 0, integer: false },
      SpecialCharsWidth: { min: 0, integer: false },
      SpecialChars: 'text',
    });
  });

  it('name each enum number as WPF does', () => {
    const names = (key: Setting['key']) => {
      const setting = row(key);
      return setting.control === 'choice'
        ? Object.fromEntries(setting.options.map(({ value, label }) => [String(value), label]))
        : null;
    };
    expect(names('HorizontalAlignment')).toEqual({ 0: 'Left', 1: 'Centre', 2: 'Right' });
    expect(names('VerticalAlignment')).toEqual({ 0: 'Top', 1: 'Middle', 2: 'Bottom' });
    expect(names('TextWrapping')).toEqual({
      0: 'Wrap, keep long words whole',
      1: 'Off',
      2: 'Wrap',
    });
  });

  it('writes weights and styles the editor reads without a problem', () => {
    const families = new Map([['x', 'X']]);
    for (const key of ['FontWeight', 'FontStyle'] as const) {
      const setting = row(key);
      const options =
        setting.control === 'weight' || setting.control === 'choice' ? setting.options : [];
      expect(options).not.toEqual([]);
      for (const { value } of options) {
        const props = { ...read({}).props, Font: 'X', [key]: String(value) };
        expect(resolveFont(props, { families, simhubNames: new Map() }).problems).toEqual([]);
      }
    }
  });

  it('shows details of equal-width characters only with their switch', () => {
    expect(own.filter((setting) => setting.shownWith !== undefined).map(({ key }) => key)).toEqual([
      'CharWidth',
      'SpecialCharsWidth',
      'SpecialChars',
    ]);
  });

  it('shows a value no list knows as it is, and a wrongly typed one as unreadable', () => {
    const item = read({ HorizontalAlignment: 3, FontWeight: 'DemiBold', FontStyle: 5 });
    expect(fieldValue([item], [row('HorizontalAlignment')])).toMatchObject({
      value: 3,
      unreadable: null,
    });
    expect(fieldValue([item], [row('FontWeight')])).toMatchObject({
      value: 'DemiBold',
      unreadable: null,
    });
    expect(fieldValue([item], [row('FontStyle')])).toMatchObject({ value: null, unreadable: '5' });
  });

  it('offers a reset only where SimHub’s default is known', () => {
    expect(own.filter(({ key }) => settingDefault('TextItem', key) === undefined)).toEqual([
      row('Font'),
      row('UseMonospacedText'),
    ]);
  });

  it('writes padding into TextPadding, keeping its other keys and their order', () => {
    const item = read({ TextPadding: { Odd: 1, PaddingLeft: 2 }, Text: 'x' });
    const next = withSetting(
      withSetting(item, 'TextPadding.PaddingTop', 4),
      'TextPadding.PaddingLeft',
      5,
    );
    expect(written(next)).toContain('"TextPadding":{"Odd":1,"PaddingLeft":5,"PaddingTop":4},');
  });

  it('takes away a TextPadding its reset leaves empty', () => {
    const item = withSetting(read({ Text: 'x' }), 'TextPadding.PaddingTop', 4);
    expect(written(withoutSetting(item, 'TextPadding.PaddingTop'))).not.toContain('TextPadding');
  });

  it('keeps the equal-width keys when the switch goes off', () => {
    const item = read({ UseMonospacedText: true, CharWidth: 30, SpecialChars: '.' });
    expect(written(withSetting(item, 'UseMonospacedText', false))).toContain(
      '"UseMonospacedText":false,"CharWidth":30,"SpecialChars":"."',
    );
  });
});

describe('hasWeight', () => {
  it('finds a weight by name or number within a face', () => {
    const faces = [
      [400, 400],
      [600, 800],
    ] as const;
    expect(
      ['Normal', 'regular', 'Medium', 'SemiBold', 'ExtraBold', 'Black', '700', 'nonsense'].filter(
        (weight) => hasWeight(faces, weight),
      ),
    ).toEqual(['Normal', 'regular', 'SemiBold', 'ExtraBold', '700']);
  });
});
