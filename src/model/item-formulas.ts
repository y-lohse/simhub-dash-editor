// An item's formulas by the property the editor names them with: those bound to a setting, and those
// of the values a `WidgetItem` passes.
import type { Binding, Item } from './dashboard';
import { formulaBinding, withFormula, withoutFormula } from './edit-formula';
import { passedName, passedValue, withoutPassedName, withPassedValue } from './received-values';

/** The formula of `property`; a passed value's in the form of a binding. */
export function itemFormula(item: Item, property: string): Binding | undefined {
  const name = item.kind === 'WidgetItem' ? passedName(property) : null;
  if (item.kind !== 'WidgetItem' || name === null) return formulaBinding(item, property);
  const passed = passedValue(item, name);
  if (passed === undefined) return undefined;
  const { ValueExpression } = passed;
  return {
    kind: 'Formula',
    props: { Mode: 2, ...(ValueExpression === undefined ? {} : { Formula: ValueExpression }) },
  };
}

export function withItemFormula(item: Item, property: string, expression: string): Item {
  const name = item.kind === 'WidgetItem' ? passedName(property) : null;
  return item.kind !== 'WidgetItem' || name === null
    ? withFormula(item, property, expression)
    : withPassedValue(item, name, expression);
}

export function withoutItemFormula(item: Item, property: string): Item {
  const name = item.kind === 'WidgetItem' ? passedName(property) : null;
  return item.kind !== 'WidgetItem' || name === null
    ? withoutFormula(item, property)
    : withoutPassedName(item, name);
}
