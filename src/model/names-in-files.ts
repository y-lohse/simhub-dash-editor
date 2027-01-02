// Where a dashboard writes the name of something it holds, in a setting or in a formula.
import { stringLiterals } from '../formula/string-literals';
import type { DashboardFile, Screen } from './dashboard';

export interface NameRef {
  /** The dashboard file the name is looked up in. */
  readonly file: string;
  readonly name: string;
  /** Written inside a formula, rather than in a setting. */
  readonly formula: boolean;
  /** e.g. `Dash.djson › Main › “gear” › Image` */
  readonly place: string;
}

/**
 * The strings `file` writes under the item keys that match `key`, under `screenKey` of its screens,
 * in the formulas of bindings that match, and in the formulas of variables, in file order. A value
 * passed to a widget is looked up in the widget.
 */
export function namesInFile(
  file: DashboardFile,
  files: readonly DashboardFile[],
  key: RegExp,
  screenKey: 'Background' | null,
  visitFormula?: (
    formula: Record<string, unknown>,
    into: string,
    place: string,
    names: readonly string[],
  ) => void,
): NameRef[] {
  const found: NameRef[] = [];
  const add = (into: string, name: string, formula: boolean, place: readonly string[]) => {
    if (name !== '') found.push({ file: into, name, formula, place: place.join(' › ') });
  };
  const formulas = (value: unknown, into: string, place: readonly string[]) => {
    if (!isObject(value)) return;
    const { Expression, PreExpression, Interpreter } = value;
    if (typeof Expression === 'string') {
      const source =
        typeof PreExpression === 'string' ? `${PreExpression}\n${Expression}` : Expression;
      const literals =
        (Interpreter ?? 0) === 0 ? (stringLiterals(Expression) ?? quoted(source)) : quoted(source);
      visitFormula?.(value, into, place.join(' › '), literals);
      for (const name of literals) add(into, name, true, place);
      return;
    }
    for (const inner of Object.values(value)) formulas(inner, into, place);
  };
  const walk = (value: unknown, into: string, place: readonly string[]) => {
    if (Array.isArray(value)) {
      for (const inner of value) walk(inner, into, place);
      return;
    }
    if (!isObject(value)) return;
    const { Name, $type, FileName } = value;
    const here =
      typeof $type === 'string' && typeof Name === 'string' ? [...place, `“${Name}”`] : place;
    for (const [property, inner] of Object.entries(value)) {
      if (typeof inner === 'string') {
        if (key.test(property)) add(into, inner, false, [...here, property]);
      } else if (property === 'Bindings' && isObject(inner)) {
        for (const [bound, binding] of Object.entries(inner)) {
          if (key.test(bound)) formulas(binding, into, [...here, `${bound} formula`]);
        }
      } else if (property === 'Variables' && typeof FileName === 'string') {
        const target = files.find(
          (other) => other.fileName.toLowerCase() === FileName.toLowerCase(),
        );
        walk(inner, target?.fileName ?? into, here);
      } else if (property === 'ValueExpression') {
        const { VariableName } = value;
        formulas(inner, into, [
          ...here,
          `variable ${typeof VariableName === 'string' ? VariableName : ''}`,
        ]);
      } else {
        walk(inner, into, here);
      }
    }
  };

  const { fileName, dashboard } = file;
  walk(dashboard.Variables, fileName, [fileName]);
  (dashboard.Screens ?? []).forEach((screen: Screen, index) => {
    const place = [fileName, screen.Name ?? `Screen ${String(index + 1)}`];
    const own = screenKey === null ? undefined : screen[screenKey];
    if (screenKey !== null && own !== undefined) add(fileName, own, false, [...place, screenKey]);
    walk(screen.Items, fileName, place);
  });
  return found;
}

/** The strings a text that is not NCalc writes between quotes. */
function quoted(source: string): string[] {
  return [...source.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)].map((match) => match[2] ?? '');
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
