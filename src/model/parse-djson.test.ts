import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { INVALID_VALUES, type Dashboard, type Item, type TextItemProps } from './dashboard';
import { serializeDjson } from './export-djson';
import { parseDjson, parseMetadata, type JsonFileResult } from './parse-djson';

const T = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;

function parse(json: unknown): { dashboard: Dashboard; warnings: string[] } {
  const result = parseDjson(strToU8(JSON.stringify(json)), 'Dash.djson');
  return { dashboard: expectOk(result), warnings: result.ok ? result.warnings : [] };
}

function expectOk<T>(result: JsonFileResult<T>): T {
  if (!result.ok) throw new Error(`Expected success, got: ${result.error.message}`);
  return result.value;
}

function dashboardWithItems(items: unknown[]): unknown {
  return { BaseWidth: 800, Screens: [{ Name: 'Main', Items: items }] };
}

function firstItem(dashboard: Dashboard): Item {
  const item = dashboard.Screens?.[0]?.Items?.[0];
  if (item === undefined) throw new Error('No item');
  return item;
}

function textItem(item: Item | undefined): TextItemProps {
  if (item?.kind !== 'TextItem') throw new Error(`Expected a TextItem, got ${String(item?.kind)}`);
  return item.props;
}

describe('parseDjson', () => {
  it('classifies items and bindings at every level and keeps every key in order', () => {
    const json = {
      Version: 2,
      BaseWidth: 800,
      Screens: [
        {
          Name: 'Main',
          AllowOverlays: true,
          BackgroundLayerScreenId: '00000000-0000-4000-8000-000000000001',
          ForegroundLayerScreenId: '00000000-0000-4000-8000-000000000002',
          Items: [
            {
              $type: T('Layer'),
              Name: 'layer',
              Childrens: [
                {
                  $type: T('GroupItem'),
                  GroupPadding: {
                    PaddingLeft: 3,
                    Bindings: { PaddingLeft: { Formula: { Expression: '3' }, Mode: 2 } },
                  },
                  ChildsMargin: {
                    MarginTop: 4,
                    Bindings: { MarginTop: { Formula: { Expression: '4' }, Mode: 2 } },
                  },
                  Childrens: [
                    {
                      $type: T('TextItem'),
                      Text: 'Hi',
                      IsTextItem: true,
                      BorderStyle: {
                        BorderColor: '#FF000000',
                        Bindings: { BorderColor: { Formula: { Expression: '1' }, Mode: 4 } },
                      },
                      TextPadding: {
                        PaddingTop: 1,
                        Bindings: { PaddingTop: { Formula: { Expression: '2' }, Mode: 2 } },
                      },
                      Bindings: { Text: { Formula: { Expression: '[Gear]' }, Mode: 2 } },
                    },
                  ],
                },
              ],
            },
            { $type: T('DialGaugeItem'), Childrens: [{ $type: T('TextItem') }] },
            { Name: 'no type' },
            { $type: T('RectangleItem'), Bindings: { Left: { Mode: 3, Odd: true } } },
          ],
        },
      ],
      Images: [],
    };
    const { dashboard, warnings } = parse(json);

    const [layer, dial, untyped, rectangle] = dashboard.Screens?.[0]?.Items ?? [];
    if (layer?.kind !== 'Layer') throw new Error('Expected a Layer');
    const group = layer.props.Childrens?.[0];
    if (group?.kind !== 'GroupItem') throw new Error('Expected a GroupItem');
    expect(group.props.GroupPadding?.Bindings?.['PaddingLeft']?.kind).toBe('Formula');
    expect(group.props.ChildsMargin?.Bindings?.['MarginTop']?.kind).toBe('Formula');
    const text = textItem(group.props.Childrens?.[0]);
    expect(text.Bindings?.['Text']?.kind).toBe('Formula');
    expect(text.BorderStyle?.Bindings?.['BorderColor']?.kind).toBe('ColorGradient');
    expect(text.TextPadding?.Bindings?.['PaddingTop']?.kind).toBe('Formula');
    if (dial?.kind !== 'Opaque') throw new Error('Expected an Opaque item');
    expect(dial.props['Childrens']).toEqual([{ $type: T('TextItem') }]);
    expect(untyped?.kind).toBe('Opaque');
    if (rectangle?.kind !== 'RectangleItem') throw new Error('Expected a RectangleItem');
    expect(rectangle.props.Bindings?.['Left']).toEqual({
      kind: 'Opaque',
      props: { Mode: 3, Odd: true },
    });

    expect(serializeDjson(dashboard)).toBe(JSON.stringify(json));
    expect(warnings).toEqual([
      'Dash.djson: 1 item of type "DialGaugeItem" cannot be edited or drawn yet; kept unchanged.',
      'Dash.djson: 1 item with no item type cannot be edited or drawn yet; kept unchanged.',
      'Dash.djson: 1 binding with Mode 3 cannot be edited or evaluated; kept unchanged.',
    ]);
  });

  it('reads a file that starts with a UTF-8 byte order mark', () => {
    const bytes = strToU8('\uFEFF{"BaseWidth": 800}');
    expect(bytes[0]).toBe(0xef);
    expect(expectOk(parseDjson(bytes, 'Dash.djson')).BaseWidth).toBe(800);
  });

  it('rejects the legacy format', () => {
    const result = parseDjson(
      strToU8(JSON.stringify({ $id: '1', Screens: { $id: '2', $values: [] } })),
      'Old.djson',
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('legacy-format');
    expect(result.error.message).toBe(
      '"Old.djson" uses the format of SimHub versions before 9.9, which this editor does not support.',
    );
  });

  it.each([['not json'], ['[1, 2]'], ['null'], ['']])('rejects %j as not a dashboard', (text) => {
    const result = parseDjson(strToU8(text), 'Dash.djson');
    expect(result).toEqual({
      ok: false,
      error: { kind: 'not-json', message: '"Dash.djson" cannot be read: it is not a JSON object.' },
    });
  });

  it('removes a wrong-typed key, records it on its object and keeps the item', () => {
    const { dashboard, warnings } = parse(
      dashboardWithItems([
        { $type: T('TextItem'), Name: 'speed', Left: '12', Top: 3, Font: null, Text: 'x' },
      ]),
    );

    const text = textItem(firstItem(dashboard));
    expect(Object.keys(text)).toEqual(['$type', 'Name', 'Top', 'Text']);
    expect(text[INVALID_VALUES]).toEqual([
      { key: 'Left', value: '12', precedingKey: 'Name' },
      { key: 'Font', value: null, precedingKey: 'Top' },
    ]);
    expect({ ...text, Top: 4 }[INVALID_VALUES]).toBe(text[INVALID_VALUES]);
    expect(JSON.stringify(text)).not.toContain('Left');
    expect(warnings).toEqual([
      'Dash.djson (screen "Main" › item "speed"): "Left" should be a number, not "12"; ignored.',
      'Dash.djson (screen "Main" › item "speed"): "Font" should be a string, not null; ignored.',
    ]);
  });

  it('records a wrong-typed first key with no preceding key', () => {
    const { dashboard } = parse({ BaseWidth: '800', BaseHeight: 480 });
    expect(dashboard[INVALID_VALUES]).toEqual([
      { key: 'BaseWidth', value: '800', precedingKey: null },
    ]);
    expect(dashboard.BaseHeight).toBe(480);
  });

  it('keeps loading when a screen or dashboard key has the wrong type', () => {
    const { dashboard, warnings } = parse({
      BaseWidth: 800,
      Screens: [
        { Name: 'Bad', Items: 5 },
        { Name: 'Good', Items: [] },
      ],
      Images: 'none',
    });

    expect(dashboard.Screens?.map((screen) => screen.Name)).toEqual(['Bad', 'Good']);
    expect(dashboard.Screens?.[0]?.Items).toBeUndefined();
    expect(dashboard.Screens?.[0]?.[INVALID_VALUES]).toEqual([
      { key: 'Items', value: 5, precedingKey: 'Name' },
    ]);
    expect(dashboard.Images).toBeUndefined();
    expect(warnings).toEqual([
      'Dash.djson (screen "Bad"): "Items" should be a list of objects, not 5; ignored.',
      'Dash.djson: "Images" should be a list of objects, not "none"; ignored.',
    ]);
  });

  it('reads the layer screen ids of a screen as strings', () => {
    const { dashboard, warnings } = parse({
      Screens: [{ Name: 'Race', BackgroundLayerScreenId: 5, ForegroundLayerScreenId: null }],
    });
    expect(dashboard.Screens?.[0]?.BackgroundLayerScreenId).toBeUndefined();
    expect(warnings).toEqual([
      'Dash.djson (screen "Race"): "BackgroundLayerScreenId" should be a string, not 5; ignored.',
      'Dash.djson (screen "Race"): "ForegroundLayerScreenId" should be a string, not null; ignored.',
    ]);
  });

  it('treats a list with a non-object element as wrong-typed as a whole', () => {
    const { dashboard } = parse(dashboardWithItems([{ $type: T('TextItem') }, 7]));
    expect(dashboard.Screens?.[0]?.Items).toBeUndefined();
    expect(dashboard.Screens?.[0]?.[INVALID_VALUES]).toEqual([
      { key: 'Items', value: [{ $type: T('TextItem') }, 7], precedingKey: 'Name' },
    ]);
  });

  it('records a binding that is not an object on its Bindings object', () => {
    const { dashboard, warnings } = parse(
      dashboardWithItems([
        {
          $type: T('TextItem'),
          Bindings: { Text: { Mode: 2 }, Visible: 'yes', TextColor: { Mode: 2 } },
        },
      ]),
    );

    const bindings = textItem(firstItem(dashboard)).Bindings;
    expect(Object.keys(bindings ?? {})).toEqual(['Text', 'TextColor']);
    expect(bindings?.[INVALID_VALUES]).toEqual([
      { key: 'Visible', value: 'yes', precedingKey: 'Text' },
    ]);
    expect(warnings).toEqual([
      'Dash.djson (screen "Main" › item 1): binding "Visible" should be an object, not "yes"; ignored.',
    ]);
  });

  it('does not classify by a wrong-typed $type or Mode', () => {
    const { dashboard } = parse(
      dashboardWithItems([
        { $type: 5 },
        { $type: T('TextItem'), Bindings: { Text: { Mode: '2' } } },
      ]),
    );
    const [opaque, text] = dashboard.Screens?.[0]?.Items ?? [];
    expect(opaque).toMatchObject({ kind: 'Opaque', props: { $type: 5 } });
    expect(textItem(text).Bindings?.['Text']?.kind).toBe('Opaque');
  });

  it('warns about integer-like keys, whose order JavaScript does not keep', () => {
    const { warnings } = parse({ BaseWidth: 800, Extra: { b: 1, '12': 2 } });
    expect(warnings).toEqual([
      'Dash.djson: keys "12" look like numbers; their position inside their object will not be kept on export.',
    ]);
  });
});

describe('parseMetadata', () => {
  it('accepts the null strings SimHub writes and removes wrong-typed values', () => {
    const result = parseMetadata(
      strToU8(JSON.stringify({ Title: 'Dash', Author: null, Width: '1920', ScreenCount: 2 })),
      'Dash.djson.metadata',
    );
    const metadata = expectOk(result);
    expect(JSON.stringify(metadata)).toBe('{"Title":"Dash","Author":null,"ScreenCount":2}');
    expect(metadata[INVALID_VALUES]).toEqual([
      { key: 'Width', value: '1920', precedingKey: 'Author' },
    ]);
    expect(result.ok && result.warnings).toEqual([
      'Dash.djson.metadata: "Width" should be a number, not "1920"; ignored.',
    ]);
  });
});
