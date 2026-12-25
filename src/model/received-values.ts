// The values a `WidgetItem` passes and what its widget takes of them: docs/format/simhub-item-model.md,
// "Values a widget receives".
import type { DashboardFile, DashboardVariable, DashboardVariables, WidgetItem } from './dashboard';
import { readsVariable } from './rename-variable';
import { asNewVariable } from './variable-identity';

/** What a problem or an open formula calls the passed value `name`, as it does a bound property. */
export function passedProperty(name: string): string {
  return `${PREFIX}${name}`;
}

const PREFIX = 'Variables.';

/** The name in a `passedProperty`; null for another property. */
export function passedName(property: string): string | null {
  return property.startsWith(PREFIX) ? property.slice(PREFIX.length) : null;
}

/** Names are compared without regard to case, and the first of a name counts. */
function indexOfName(variables: readonly DashboardVariable[], name: string): number {
  return variables.findIndex((variable) => sameName(variable.VariableName, name));
}

function sameName(a: string | undefined, b: string | undefined): boolean {
  return (a ?? '').toLowerCase() === (b ?? '').toLowerCase();
}

/** All that the item passes, in its order. */
export function passedBy(item: WidgetItem): readonly DashboardVariable[] {
  return item.props.Variables?.DashboardVariables ?? [];
}

/** The value the item passes under the name; undefined when it passes none. */
export function passedValue(item: WidgetItem, name: string): DashboardVariable | undefined {
  const passed = passedBy(item);
  return passed[indexOfName(passed, name)];
}

/** Each passed value that counts, which is the first of its name. */
export function countingValues(item: WidgetItem): DashboardVariable[] {
  const passed = passedBy(item);
  return passed.filter((variable, index) => firstOfName(passed, variable, index));
}

function firstOfName(
  variables: readonly DashboardVariable[],
  { VariableName }: DashboardVariable,
  index: number,
): boolean {
  return indexOfName(variables, VariableName ?? '') === index;
}

/** A variable of the widget that takes its value from the dashboard, or a passed one it reads. */
export interface ReceivedValue {
  readonly name: string;
  /** What the item passes; null when it leaves the widget's own value. */
  readonly passed: PassedValue | null;
  /** The place in the widget file's list; null when the widget reads it without declaring it. */
  readonly declaredAt: number | null;
}

export interface PassedValue {
  /** Its place among what the item passes. */
  readonly index: number;
  readonly variable: DashboardVariable;
}

/** A passed value with no effect. */
export interface UnusedValue extends PassedValue {
  readonly why: 'repeated' | 'not taken' | 'not read';
}

export interface ReceivedValues {
  /** Those the widget declares in its order, then the others. */
  readonly received: readonly ReceivedValue[];
  readonly unused: readonly UnusedValue[];
}

/** What the item sets and leaves of the widget `file`; without a file, what it passes. */
export function receivedValues(item: WidgetItem, file: DashboardFile | undefined): ReceivedValues {
  const passed = passedBy(item);
  const declared = file?.dashboard.Variables?.DashboardVariables ?? [];
  const received: ReceivedValue[] = [];
  declared.forEach((own, declaredAt) => {
    if (own.OverrideWithParentDashboardVariableWhenAvailable !== true) return;
    if (!firstOfName(declared, own, declaredAt)) return;
    const name = own.VariableName ?? '';
    const index = indexOfName(passed, name);
    const variable = passed[index];
    received.push({
      name,
      passed: variable === undefined ? null : { index, variable },
      declaredAt,
    });
  });
  const unused: UnusedValue[] = [];
  passed.forEach((variable, index) => {
    const name = variable.VariableName ?? '';
    const own = declared[indexOfName(declared, name)];
    if (!firstOfName(passed, variable, index)) unused.push({ index, variable, why: 'repeated' });
    else if (own !== undefined) {
      if (own.OverrideWithParentDashboardVariableWhenAvailable !== true) {
        unused.push({ index, variable, why: 'not taken' });
      }
    } else if (file === undefined || readsVariable(file, name)) {
      received.push({ name, passed: { index, variable }, declaredAt: null });
    } else unused.push({ index, variable, why: 'not read' });
  });
  return { received, unused };
}

/** Marks a `Variables` made here, so that removing its last value removes it. */
const CREATED = Symbol('createdForValue');

type Created = DashboardVariables & { [CREATED]?: true };

/**
 * The item passing `expression` under the name, in the value it already passes or in a new one
 * behind the others; the item itself when nothing changes.
 */
export function withPassedValue(item: WidgetItem, name: string, expression: string): WidgetItem {
  const passed = passedBy(item);
  const index = indexOfName(passed, name);
  const current = passed[index];
  if (current === undefined) {
    return withPassed(item, [
      ...passed,
      asNewVariable({
        VariableName: name,
        EvaluateOnlyOnce: false,
        OverrideWithParentDashboardVariableWhenAvailable: true,
        ValueExpression: { Expression: expression },
        EvaluateBeforeScreenRoles: false,
      }),
    ]);
  }
  if (current.ValueExpression?.Expression === expression) return item;
  const ValueExpression = { ...current.ValueExpression, Expression: expression };
  return withPassed(item, passed.with(index, { ...current, ValueExpression }));
}

/** The item without the value at `index` of those it passes. */
export function withoutPassedValue(item: WidgetItem, index: number): WidgetItem {
  const passed = passedBy(item);
  if (passed[index] === undefined) return item;
  const rest = passed.toSpliced(index, 1);
  const variables: Created | undefined = item.props.Variables;
  if (rest.length === 0 && variables?.[CREATED] === true) {
    const props = { ...item.props };
    delete props.Variables;
    return { ...item, props };
  }
  return withPassed(item, rest);
}

/** As `withoutPassedValue`, for the value that counts under the name. */
export function withoutPassedName(item: WidgetItem, name: string): WidgetItem {
  return withoutPassedValue(item, indexOfName(passedBy(item), name));
}

function withPassed(item: WidgetItem, passed: DashboardVariable[]): WidgetItem {
  const created: Created = { [CREATED]: true };
  const Variables = { ...(item.props.Variables ?? created), DashboardVariables: passed };
  return { ...item, props: { ...item.props, Variables } };
}
