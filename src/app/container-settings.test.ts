// What the settings of layers, groups and widgets write, against docs/format/simhub-item-model.md
// ("Layers", "Serialisation details", "Widgets in a frame").
import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Item } from '../model/dashboard';
import { serializeDjson } from '../model/export-djson';
import { withoutSetting, withSetting } from '../model/item-settings';
import { parseDjson } from '../model/parse-djson';
import { SETTINGS, type Setting } from './setting-table';

function read(type: string, rest: object): Item {
  const $type = `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${type}, SimHub.Plugins`;
  const file = { Screens: [{ Items: [{ $type, ...rest }] }] };
  const parsed = parseDjson(strToU8(JSON.stringify(file)), 'test.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const item = parsed.value.Screens?.[0]?.Items?.[0];
  if (item === undefined) throw new Error('no item');
  return item;
}

const written = (item: Item) =>
  serializeDjson({ Screens: [{ Items: [item] }] }).replace(/\s*\n\s*|(?<=":) /g, '');

const own = (kind: Item['kind']) =>
  SETTINGS.filter((setting) => setting.section === 'own' && setting.kinds.includes(kind));

/** What a row's field can write. */
function writes(setting: Setting): unknown {
  switch (setting.control) {
    case 'choice':
      return Object.fromEntries(setting.options.map(({ value, label }) => [String(value), label]));
    case 'number':
      return { min: setting.min, max: setting.max, integer: setting.integer };
    default:
      return setting.control;
  }
}

/** The rows of `kind` as shown while the placement is `positioning`. */
const rows = (kind: Item['kind'], positioning?: number) =>
  Object.fromEntries(
    own(kind)
      .filter(
        ({ shownWith }) =>
          shownWith === undefined || shownWith.values.some((value) => value === positioning),
      )
      .map((setting) => [setting.key, writes(setting)]),
  );

const side = { min: 0, max: Infinity, integer: true };
const distance = { min: -Infinity, max: Infinity, integer: false };
const boxes = Object.fromEntries(
  ['GroupPadding.Padding', 'ChildsMargin.Margin'].flatMap((prefix) =>
    ['Top', 'Right', 'Bottom', 'Left'].map((name) => [`${prefix}${name}`, side]),
  ),
);

describe('the settings of containers and widgets', () => {
  it('writes a layer’s copies as SimHub reads them', () => {
    expect(rows('Layer')).toEqual({
      Repetitions: { min: 0, max: 256, integer: true },
      RepeatTopOffset: distance,
      RepeatLeftOffset: distance,
    });
  });

  it('writes a group’s enums as their numbers, with the alignments that act', () => {
    const placement = {
      0: 'Free',
      1: 'In a column',
      2: 'In a row',
      3: 'Each fills the group',
    };
    expect(rows('GroupItem', 0)).toEqual({ ChildsPositioning: placement, ...boxes });
    expect(rows('GroupItem', 3)).toEqual({ ChildsPositioning: placement, ...boxes });
    expect(rows('GroupItem', 1)).toEqual({
      ChildsPositioning: placement,
      ChildsPositioningAlignment: { 0: 'Top', 1: 'Middle', 2: 'Bottom' },
      ChildAlignmentHorizontal: {
        0: 'Own position',
        1: 'Left',
        2: 'Centre',
        3: 'Right',
        4: 'Stretch',
      },
      ...boxes,
    });
    expect(rows('GroupItem', 2)).toEqual({
      ChildsPositioning: placement,
      ChildsPositioningAlignment: { 0: 'Left', 1: 'Centre', 2: 'Right' },
      ChildAlignmentVertical: {
        0: 'Own position',
        1: 'Top',
        2: 'Middle',
        3: 'Bottom',
        4: 'Stretch',
      },
      ...boxes,
    });
  });

  it('writes a widget’s file name, screen index and switches', () => {
    expect(rows('WidgetItem')).toEqual({
      FileName: 'widgetFile',
      InitialScreenIndex: 'screen',
      AutoSize: 'switch',
      FreezePageChanges: 'switch',
      EnableScreenRolesAndActivation: 'switch',
    });
  });

  it('writes a group’s sides, keeping other keys and their order', () => {
    const item = read('GroupItem', { GroupPadding: { Odd: 1 }, ChildsMargin: {}, Extra: 2 });
    const next = withSetting(
      withSetting(item, 'GroupPadding.PaddingTop', 4),
      'ChildsMargin.MarginLeft',
      3,
    );
    expect(written(next)).toContain(
      '"GroupPadding":{"Odd":1,"PaddingTop":4},"ChildsMargin":{"MarginLeft":3},"Extra":2',
    );
    // SimHub writes both objects on every group, so they stay.
    expect(written(withoutSetting(next, 'ChildsMargin.MarginLeft'))).toContain('"ChildsMargin":{}');
  });

  it('keeps the alignment keys a changed placement no longer uses', () => {
    const item = read('GroupItem', { ChildsPositioning: 1, ChildAlignmentHorizontal: 3 });
    expect(written(withSetting(item, 'ChildsPositioning', 2))).toContain(
      '"ChildsPositioning":2,"ChildAlignmentHorizontal":3',
    );
  });
});
