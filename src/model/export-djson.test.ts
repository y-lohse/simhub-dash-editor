import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { INVALID_VALUES, type Dashboard, type Item, type TextItemProps } from './dashboard';
import { serializeDjson, serializeMetadata } from './export-djson';
import { parseDjson, parseMetadata } from './parse-djson';

const T = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;

function parse(json: unknown): Dashboard {
  const result = parseDjson(strToU8(JSON.stringify(json)), 'Dash.djson');
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

function dashboardWithItems(items: unknown[]): unknown {
  return { BaseWidth: 800, Screens: [{ Name: 'Main', Items: items }] };
}

function items(dashboard: Dashboard): Item[] {
  return dashboard.Screens?.[0]?.Items ?? [];
}

function textItem(item: Item | undefined): TextItemProps {
  if (item?.kind !== 'TextItem') throw new Error(`Expected a TextItem, got ${String(item?.kind)}`);
  return item.props;
}

function withItems(dashboard: Dashboard, newItems: Item[]): Dashboard {
  const [screen] = dashboard.Screens ?? [];
  return { ...dashboard, Screens: [{ ...screen, Items: newItems }] };
}

describe('serializeDjson', () => {
  it('writes the file it was parsed from, unwrapping items and bindings at every level', () => {
    const json = {
      BaseWidth: 800,
      Screens: [
        {
          Name: 'Main',
          Items: [
            {
              $type: T('GroupItem'),
              GroupPadding: { Bindings: { PaddingLeft: { Mode: 2 } } },
              ChildsMargin: { Bindings: { MarginTop: { Mode: 2 } } },
              Childrens: [
                {
                  $type: T('TextItem'),
                  Text: 'a\r\nb',
                  BorderStyle: { Bindings: { BorderTop: { Mode: 2, Formula: {} } } },
                  TextPadding: { Bindings: { PaddingTop: { Mode: 2 } } },
                  Bindings: { TextColor: { Mode: 4, StartColor: '#FF000000' } },
                  Unknown: { kind: 'x', props: {} },
                },
              ],
            },
            { $type: T('DialGaugeItem'), Childrens: [{ kind: 'TextItem', props: {} }] },
          ],
        },
      ],
      Metadata: { Title: null },
    };
    expect(serializeDjson(parse(json))).toBe(JSON.stringify(json));
  });

  it('puts invalid values back after the key they followed, in their original order', () => {
    const json = {
      BaseWidth: '800',
      Screens: [{ Name: 'Main', Items: [] }],
      Images: [{ Name: 'logo', Length: '3', Width: null, MD5: 'x' }],
      BackgroundColor: 5,
    };
    const dashboard = parse(json);
    expect(dashboard[INVALID_VALUES]).toHaveLength(2);
    expect(serializeDjson(dashboard)).toBe(JSON.stringify(json));
  });

  it('puts back invalid values inside items, bindings and their nested objects', () => {
    const json = dashboardWithItems([
      {
        $type: T('TextItem'),
        Left: '1',
        Top: '2',
        Text: 'x',
        Font: null,
        BorderStyle: { BorderTop: 'thick', Bindings: { BorderTop: 'no' } },
        Bindings: { Text: { Mode: 2, Formula: { Expression: 1 } }, Visible: true },
      },
    ]);
    expect(serializeDjson(parse(json))).toBe(JSON.stringify(json));
  });

  it("drops an invalid value whose key the user has set, keeping the user's value", () => {
    const dashboard = parse(dashboardWithItems([{ $type: T('TextItem'), Left: '12', Top: 3 }]));
    const text = textItem(items(dashboard)[0]);
    const edited = withItems(dashboard, [{ kind: 'TextItem', props: { ...text, Left: 20 } }]);

    expect(serializeDjson(edited)).toBe(
      JSON.stringify(dashboardWithItems([{ $type: T('TextItem'), Top: 3, Left: 20 }])),
    );
  });

  it('puts an invalid value at the end when the key it followed is gone', () => {
    const dashboard = parse(
      dashboardWithItems([{ $type: T('TextItem'), Name: 'n', Left: '12', Top: 3 }]),
    );
    const props = { ...textItem(items(dashboard)[0]) };
    delete props.Name;
    const edited = withItems(dashboard, [{ kind: 'TextItem', props }]);

    expect(serializeDjson(edited)).toBe(
      JSON.stringify(dashboardWithItems([{ $type: T('TextItem'), Top: 3, Left: '12' }])),
    );
  });

  it('keeps invalid values with their item when items are reordered', () => {
    const dashboard = parse(
      dashboardWithItems([
        { $type: T('TextItem'), Name: 'a', Left: 'bad' },
        { $type: T('TextItem'), Name: 'b', Top: 'worse' },
      ]),
    );
    const [first, second] = items(dashboard);
    if (first === undefined || second === undefined) throw new Error('Expected two items');

    expect(serializeDjson(withItems(dashboard, [second, first]))).toBe(
      JSON.stringify(
        dashboardWithItems([
          { $type: T('TextItem'), Name: 'b', Top: 'worse' },
          { $type: T('TextItem'), Name: 'a', Left: 'bad' },
        ]),
      ),
    );
  });

  it.each([
    ['Layer', 'BorderStyle', 'abc'],
    ['Layer', 'BorderStyle', { Bindings: { BorderColor: { Mode: 2 } } }],
    ['RectangleItem', 'TextPadding', 'pq'],
    ['RectangleItem', 'TextPadding', { Bindings: { PaddingTop: { Mode: 2 } } }],
    ['TextItem', 'GroupPadding', { Bindings: { PaddingTop: { Mode: 2 } } }],
    ['Layer', 'ChildsMargin', { Bindings: { MarginTop: { Mode: 2 } } }],
    ['TextItem', 'Childrens', [{ $type: T('TextItem'), Left: 1 }]],
    ['WidgetItem', 'Childrens', 'x'],
  ])('writes back a %s with an undeclared %s (%j) unchanged', (kind, key, value) => {
    const json = dashboardWithItems([{ $type: T(kind), Name: 'n', [key]: value }]);
    expect(serializeDjson(parse(json))).toBe(JSON.stringify(json));
  });

  it('keeps TextMask as written, where the file has it', () => {
    const json = dashboardWithItems([
      { $type: T('TextItem'), TextMask: '0000000000', Text: 'a', TextMaskColor: '#FF808080' },
      { $type: T('TextItem'), TextMask: '' },
      { $type: T('TextItem'), Text: 'b', TextMask: 8, FontSize: 20 },
    ]);
    const dashboard = parse(json);
    expect(textItem(items(dashboard)[0]).TextMask).toBe('0000000000');
    expect(serializeDjson(dashboard)).toBe(JSON.stringify(json));
  });

  it('writes $type first', () => {
    const props: TextItemProps = {
      Name: 'new',
      $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins',
    };
    const dashboard: Dashboard = { Screens: [{ Items: [{ kind: 'TextItem', props }] }] };
    expect(serializeDjson(dashboard)).toBe(
      JSON.stringify({ Screens: [{ Items: [{ $type: T('TextItem'), Name: 'new' }] }] }),
    );
  });

  it('keeps a "__proto__" key as a plain key', () => {
    const text = '{"BaseWidth":800,"__proto__":{"Left":1}}';
    const result = parseDjson(strToU8(text), 'Dash.djson');
    if (!result.ok) throw new Error(result.error.message);
    expect(serializeDjson(result.value)).toBe(text);
  });
});

describe('serializeMetadata', () => {
  it("writes SimHub's indented layout with CRLF line endings and puts invalid values back", () => {
    const json = { Title: 'Dash', Width: '1920', Height: 480 };
    const result = parseMetadata(strToU8(JSON.stringify(json)), 'Dash.djson.metadata');
    if (!result.ok) throw new Error(result.error.message);
    expect(serializeMetadata(result.value)).toBe(
      '{\r\n  "Title": "Dash",\r\n  "Width": "1920",\r\n  "Height": 480\r\n}',
    );
  });
});
