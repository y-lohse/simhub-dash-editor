import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { setActions, withAction, withSimulatedKey } from './button-item';
import type { ButtonItem } from './dashboard';
import { serializeDjson } from './export-djson';
import { parseDjson } from './parse-djson';

const TYPE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.ButtonItem, SimHub.Plugins';

/** A button as SimHub writes one with an input name, with two keys the model does not declare. */
const WRITTEN = {
  $type: TYPE,
  SimulatedKey: 0,
  SimulatedKeyV2: { Win: false, Ctrl: false, Alt: false, Shift: false, Extra: 1 },
  SimulateKey: false,
  TriggerAction: 'None',
  TriggerSimHubInputName: 'ButtonA',
  TriggerControlMapperRoleName: '',
  Behavior: { $type: 'Some.Behavior', Settings: { Action: 5 } },
  IsEnabled: true,
  Childrens: [],
  Name: 'go',
};

function parse(raw: object): ButtonItem {
  const parsed = parseDjson(
    strToU8(JSON.stringify({ Screens: [{ Items: [raw] }] })),
    'button.djson',
  );
  if (!parsed.ok) throw new Error(parsed.error.message);
  const item = parsed.value.Screens?.[0]?.Items?.[0];
  if (item?.kind !== 'ButtonItem') throw new Error('not a button');
  return item;
}

/** The item as export writes it. */
function written(item: ButtonItem): string {
  const text = serializeDjson({ Screens: [{ Items: [item] }] });
  const start = '{"Screens":[{"Items":[';
  expect(text.startsWith(start)).toBe(true);
  return text.slice(start.length, -']}]}'.length);
}

describe('button export', () => {
  it('writes an unedited button as it was, byte for byte', () => {
    expect(written(parse(WRITTEN))).toBe(JSON.stringify(WRITTEN));
  });

  it('writes back values of the wrong type, in the key sub-object too', () => {
    const raw = { ...WRITTEN, IsEnabled: 'yes', SimulatedKeyV2: { KeyCode: 'A', Win: false } };
    expect(written(parse(raw))).toBe(JSON.stringify(raw));
  });
});

describe('setActions', () => {
  const of = (props: object) => setActions(parse({ $type: TYPE, ...props }).props);

  it('lists what is set, however many', () => {
    expect(of({ TriggerAction: 'None', TriggerSimHubInputName: '' })).toEqual([]);
    expect(
      of({ TriggerAction: 'A.B', TriggerSimHubInputName: 'c', TriggerControlMapperRoleName: 'd' }),
    ).toEqual(['simhub', 'input', 'role']);
    expect(of({ TriggerControlMapperRoleName: 'None' })).toEqual([]);
  });

  it('counts a formula as set', () => {
    const Formula = { Expression: "'x'" };
    expect(of({ Bindings: { TriggerControlMapperRoleName: { Mode: 2, Formula } } })).toEqual([
      'role',
    ]);
  });

  it('counts SimulateKey without a key only when there is nothing else', () => {
    expect(of({ SimulateKey: true })).toEqual(['key']);
    expect(of({ SimulateKey: true, TriggerSimHubInputName: 'MyButton' })).toEqual(['input']);
    expect(
      of({ SimulateKey: true, TriggerSimHubInputName: 'a', SimulatedKeyV2: { KeyCode: 65 } }),
    ).toEqual(['input', 'key']);
    expect(of({ SimulateKey: false, SimulatedKeyV2: { KeyCode: 65 } })).toEqual([]);
  });
});

describe('withAction', () => {
  it('clears the other actions as SimHub writes none, in place', () => {
    expect(written(withAction(parse(WRITTEN), 'simhub'))).toBe(
      JSON.stringify({ ...WRITTEN, TriggerSimHubInputName: '' }),
    );
  });

  it('switches to a key press and back', () => {
    const pressing = withAction(parse(WRITTEN), 'key');
    expect(written(pressing)).toBe(
      JSON.stringify({ ...WRITTEN, SimulateKey: true, TriggerSimHubInputName: '' }),
    );
    const recorded = withSimulatedKey(pressing, {
      KeyCode: 82,
      Win: false,
      Ctrl: true,
      Alt: false,
      Shift: false,
    });
    const none = withAction(recorded, 'none');
    expect(none.props.SimulateKey).toBe(false);
    expect(none.props.SimulatedKeyV2).toEqual(WRITTEN.SimulatedKeyV2);
  });

  it('writes the two keys SimHub would otherwise fill itself, and no other absent one', () => {
    expect(written(withAction(parse({ $type: TYPE, Name: 'bare' }), 'simhub'))).toBe(
      JSON.stringify({
        $type: TYPE,
        Name: 'bare',
        TriggerSimHubInputName: '',
        SimulateKey: false,
      }),
    );
  });

  it('removes the formulas of the actions it clears, and keeps the others', () => {
    const binding = { Mode: 2, Formula: { Expression: "'x'" } };
    const item = parse({
      ...WRITTEN,
      Bindings: { TriggerAction: binding, Visible: binding, TriggerSimHubInputName: binding },
    });
    const next = withAction(item, 'input');
    expect(Object.keys(next.props.Bindings ?? {})).toEqual(['Visible', 'TriggerSimHubInputName']);
  });

  it('is the item itself when nothing changes', () => {
    const item = parse(WRITTEN);
    expect(withAction(item, 'input')).toBe(item);
  });
});

describe('withSimulatedKey', () => {
  const key = { KeyCode: 112, Win: false, Ctrl: false, Alt: false, Shift: false };

  it('writes KeyCode first, keeps unknown keys, and drops the old number', () => {
    const item = withSimulatedKey(parse({ ...WRITTEN, SimulatedKey: 71 }), key);
    expect(JSON.stringify(item.props.SimulatedKeyV2)).toBe(
      '{"KeyCode":112,"Win":false,"Ctrl":false,"Alt":false,"Shift":false,"Extra":1}',
    );
    expect(item.props.SimulatedKey).toBe(0);
    expect(item.props.SimulateKey).toBe(true);
    expect(withSimulatedKey(item, key)).toBe(item);
  });
});
