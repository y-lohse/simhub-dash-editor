import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DashboardFile, WidgetItem } from './dashboard';
import { itemFormula, withItemFormula, withoutItemFormula } from './item-formulas';
import { parseDjson } from './parse-djson';
import {
  passedName,
  passedProperty,
  receivedValues,
  withoutPassedValue,
  withPassedValue,
} from './received-values';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

const variable = (VariableName: string, Expression: string, rest = {}) => ({
  VariableName,
  ValueExpression: { Expression },
  ...rest,
});
const taken = (name: string) =>
  variable(name, '1', { OverrideWithParentDashboardVariableWhenAvailable: true });

function file(variables: object[], text = ''): DashboardFile {
  const dashboard = {
    Variables: { DashboardVariables: variables },
    Screens: [
      {
        Items: [
          {
            $type: `${MODELS}.TextItem, SimHub.Plugins`,
            Bindings: { Text: { Mode: 2, Formula: { Expression: text } } },
          },
        ],
      },
    ],
  };
  const read = parseDjson(strToU8(JSON.stringify(dashboard)), 'W.djson');
  if (!read.ok) throw new Error(read.error.message);
  return { fileName: 'W.djson', dashboard: read.value, metadata: null, images: null };
}
function item(passed?: object[]): WidgetItem {
  // A name of its own, as `Extra` is not a declared key.
  const Variables = { Extra: 7, DashboardVariables: passed };
  return {
    kind: 'WidgetItem',
    props: {
      $type: `${MODELS}.WidgetItem, SimHub.Plugins`,
      FileName: 'W.djson',
      ...(passed === undefined ? {} : { Variables }),
    },
  };
}
const lines = (passed: object[], shown: DashboardFile | undefined) => {
  const { received, unused } = receivedValues(item(passed), shown);
  return [
    ...received.map(
      (one) => `${one.name}: ${one.passed === null ? 'own' : String(one.passed.index)}`,
    ),
    ...unused.map((one) => `${one.variable.VariableName ?? ''} ${one.why}`),
  ];
};

describe('the values a widget receives', () => {
  it('has a line for each variable taken from the dashboard, in the widget’s order', () => {
    const shown = file([taken('A'), variable('Own', '2'), taken('B'), taken('a')]);
    expect(lines([variable('b', '5')], shown)).toEqual(['A: own', 'B: 0']);
  });

  it('marks what has no effect, and says why', () => {
    const shown = file([taken('A'), variable('Own', '2')], '[variable.Read] + 1');
    const passed = [
      variable('a', '1'),
      variable('A', '2'),
      variable('own', '3'),
      variable('READ', '4'),
      variable('Never', '5'),
    ];
    expect(lines(passed, shown)).toEqual([
      'A: 0',
      'READ: 3',
      'A repeated',
      'own not taken',
      'Never not read',
    ]);
  });

  it('calls nothing unused while the widget is unknown', () => {
    expect(lines([variable('x', '1')], undefined)).toEqual(['x: 0']);
  });
});

describe('setting and taking away a passed value', () => {
  const passed = [{ Odd: 1, ...variable('A', '1', { Later: 2 }) }, variable('B', '2')];

  it('keeps the order, the undeclared keys and the written name', () => {
    const changed = withPassedValue(item(passed), 'a', '9');
    expect(changed.props.Variables).toEqual({
      Extra: 7,
      DashboardVariables: [{ ...passed[0], ValueExpression: { Expression: '9' } }, passed[1]],
    });
    expect(JSON.stringify(changed).replace('"9"', '"1"')).toBe(JSON.stringify(item(passed)));
    const odd = { VariableName: 'A', ValueExpression: { Odd: 2, Expression: '1' } };
    expect(withPassedValue(item([odd]), 'A', '9').props.Variables?.DashboardVariables).toEqual([
      { VariableName: 'A', ValueExpression: { Odd: 2, Expression: '9' } },
    ]);
  });

  it('adds one behind the others', () => {
    const { DashboardVariables: list } =
      withPassedValue(item(passed), 'C', '3').props.Variables ?? {};
    expect(list?.map((one) => one.VariableName)).toEqual(['A', 'B', 'C']);
  });

  it('gives the same item for the same formula, and the item it was once removed', () => {
    const before = item(passed);
    expect(withPassedValue(before, 'A', '1')).toBe(before);
    const bare = item();
    const set = withPassedValue(bare, 'New', '1');
    expect(withoutPassedValue(set, 0)).toEqual(bare);
    // A list the file had stays, empty.
    expect(withoutPassedValue(item([variable('A', '1')]), 0).props.Variables).toEqual({
      Extra: 7,
      DashboardVariables: [],
    });
  });

  it('is edited as a formula of the item, apart from its settings', () => {
    expect(passedName(passedProperty('A.b'))).toBe('A.b');
    expect(passedName('FileName')).toBeNull();
    const start = item(passed);
    const property = passedProperty('b');
    expect(itemFormula(start, property)?.props).toMatchObject({ Formula: { Expression: '2' } });
    const changed = withItemFormula(start, property, '3');
    expect(itemFormula(changed, property)?.props).toMatchObject({ Formula: { Expression: '3' } });
    expect(itemFormula(withoutItemFormula(changed, property), property)).toBeUndefined();
    expect(itemFormula(withItemFormula(start, 'FileName', "'x'"), 'FileName')).toBeDefined();
  });
});
