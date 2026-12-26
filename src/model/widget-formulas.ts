// What formulas need to give the same in a widget as in the file they come from:
// docs/decisions/0034-turning-items-into-a-widget.md.
import {
  formulaReads,
  variableRead,
  withReplacements,
  type FormulaCall,
  type FormulaReads,
  type Replacement,
} from '../formula/formula-reads';
import { childItems, isContainer, withChildItems } from './containers';
import type { Dashboard, DashboardFile, Formula, Item, Layer } from './dashboard';
import { isFormula, withDashboard } from './rename-variable';

/** A variable the widget gets, and the formula in the old file that gives its value. */
export interface PassedVariable {
  readonly name: string;
  readonly expression: string;
}

/** A formula that may give something else in the widget. */
export interface FormulaAtRisk {
  /** e.g. `“gear” › Text` */
  readonly place: string;
  readonly reason: string;
}

export interface FormulasForWidget {
  readonly items: readonly Item[];
  readonly passed: readonly PassedVariable[];
  readonly atRisk: readonly FormulaAtRisk[];
}

/** What is around the items that go into the widget. */
export interface Surroundings {
  /** The variables a formula of the old file can read, its own first. */
  readonly variables: readonly string[];
  /** How many layers around the items may repeat them. */
  readonly repeatedLayers: number;
  /** The old file without the items. */
  readonly rest: DashboardFile;
  /** Those of its items that are computed after the first and before the last of the items. */
  readonly between: readonly Item[];
}

const DASHBOARD_CALLS: Readonly<Record<string, string>> = {
  dashboardwidth: 'DashboardWidth',
  dashboardheight: 'DashboardHeight',
  activescreenname: 'ActiveScreenName',
};

/** The items as they are to be written in the widget, and what it has to be passed for them. */
export function formulasForWidget(
  items: readonly Item[],
  { variables, repeatedLayers, rest, between }: Surroundings,
): FormulasForWidget {
  const atRisk: FormulaAtRisk[] = [];
  const reads = new Map<string, string>();
  const outside = storedKeys(rest);
  const betweenKeys = storedKeys(asFile(between));
  const inside = storedKeys(asFile(items));

  changeFormulas(items, (formula) => {
    for (const name of readNcalc(formula)?.variables ?? []) {
      if (!reads.has(name.toLowerCase())) reads.set(name.toLowerCase(), name);
    }
    return formula;
  });
  const spelled = new Map(reads);
  for (const name of variables.toReversed()) {
    if (reads.has(name.toLowerCase())) spelled.set(name.toLowerCase(), name);
  }

  // By expression, so that two formulas asking for the same share a variable.
  const passedCalls = new Map<string, string>();
  const taken = new Set([...reads.keys(), ...variables.map((name) => name.toLowerCase())]);
  const pass = (wanted: string, expression: string): string => {
    const known = passedCalls.get(expression);
    if (known !== undefined) return known;
    let name = wanted;
    for (let number = 2; taken.has(name.toLowerCase()); number++) {
      name = `${wanted}${String(number)}`;
    }
    taken.add(name.toLowerCase());
    passedCalls.set(expression, name);
    return name;
  };

  const written = changeFormulas(items, (formula, place, layers) => {
    const risk = (reason: string) => {
      if (!atRisk.some((known) => known.place === place && known.reason === reason)) {
        atRisk.push({ place, reason });
      }
    };
    const source = formula.Expression ?? '';
    if (source.trim() === '') return formula;
    if ((formula.Interpreter ?? 0) !== 0) {
      risk('it is JavaScript, which the editor does not read');
      return formula;
    }
    const found = formulaReads(source);
    if (found === null) {
      risk('it has a syntax error');
      return formula;
    }
    if (found.computedNames.some((start) => mayName(start, variables))) {
      risk('it computes the name of a variable');
    }
    const replacements = found.calls.flatMap((call): Replacement[] => {
      const replaced = (name: string, expression: string) => [
        { start: call.start, end: call.end, text: variableRead(pass(name, expression)) },
      ];
      const known = DASHBOARD_CALLS[call.name];
      if (known !== undefined && call.args.length === 0) {
        return replaced(known, `${call.name}()`);
      }
      switch (call.name) {
        case 'repeatindex': {
          if (repeatedLayers === 0) return [];
          const depth = depthOf(call);
          if (depth === null || layers.unsure) {
            risk('it reads the copy number of a layer that is not known beforehand');
            return [];
          }
          const around = depth - layers.repeated;
          // Of a layer that goes along; or of one that is not there, which fails anywhere.
          if (around < 0 || around >= repeatedLayers) return [];
          return around === 0
            ? replaced('RepeatIndex', 'repeatindex()')
            : replaced(`RepeatIndex${String(around)}`, `repeatindex(${String(around)})`);
        }
        case 'getvalue': {
          const key = keyOf(call);
          if (!meets(key, outside.set)) return [];
          const alone = !meets(key, inside.set) && !meets(key, betweenKeys.set);
          if (key === null || !alone || !call.args.every(isLiteral)) {
            risk('it reads a value that formulas outside the widget set');
            return [];
          }
          return replaced(nameFor(key), source.slice(call.start, call.end));
        }
        case 'setvalue':
          if (meets(keyOf(call), outside.read)) {
            risk('it sets a value that formulas outside the widget read');
          }
          return [];
        default:
          return [];
      }
    });
    return replacements.length === 0
      ? formula
      : { ...formula, Expression: withReplacements(source, replacements) };
  });

  return {
    items: written,
    passed: [
      ...[...spelled.values()].map((name) => ({ name, expression: variableRead(name) })),
      ...[...passedCalls].map(([expression, name]) => ({ name, expression })),
    ],
    atRisk,
  };
}

/** Whether the layer can have more than one copy. */
export function mayRepeat({ props }: Layer): boolean {
  return props.Bindings?.['Repetitions'] !== undefined || (props.Repetitions ?? 0) > 0;
}

/** The repeated layers of the widget that a formula is in. */
interface Layers {
  readonly repeated: number;
  /** Whether that number depends on a formula, or on an unsupported item. */
  readonly unsure: boolean;
}

type ChangeFormula = (formula: Formula, place: string, layers: Layers) => Formula;

/** The items with every formula in them replaced by what `change` makes of it. */
function changeFormulas(items: readonly Item[], change: ChangeFormula): Item[] {
  const changed = (item: Item, layers: Layers): Item => {
    const children = childItems(item);
    // Its items are in other layers than its own formulas.
    const own = children.length === 0 || !isContainer(item) ? item : withChildItems(item, []);
    const around =
      item.kind === 'Opaque' && Array.isArray(item.props['Childrens'])
        ? { ...layers, unsure: true }
        : layers;
    const alone = asFile([own]);
    const after = withDashboard(alone, (object, place) =>
      // The place starts with the file and the screen.
      isFormula(object) ? change(object, place.slice(2).join(' › '), around) : object,
    );
    const next = after === alone ? own : (after.dashboard.Screens?.[0]?.Items?.[0] ?? own);
    if (!isContainer(item) || !isContainer(next)) return next;
    const inside =
      item.kind === 'Layer' && mayRepeat(item)
        ? {
            repeated: layers.repeated + 1,
            unsure: layers.unsure || item.props.Bindings?.['Repetitions'] !== undefined,
          }
        : layers;
    const contents = children.map((child) => changed(child, inside));
    if (contents.every((child, i) => child === children[i])) {
      return next === own ? item : withChildItems(next, children);
    }
    return withChildItems(next, contents);
  };
  return items.map((item) => changed(item, { repeated: 0, unsure: false }));
}

function asFile(items: readonly Item[]): DashboardFile {
  const dashboard: Dashboard = { Screens: [{ Items: [...items] }] };
  return { fileName: '', dashboard, metadata: null, images: null };
}

function readNcalc({ Expression = '', Interpreter = 0 }: Formula): FormulaReads | null {
  return Interpreter === 0 ? formulaReads(Expression) : null;
}

/** The keys of `getvalue` and `setvalue`; null stands for one that is not known. */
interface StoredKeys {
  readonly read: ReadonlySet<string | null>;
  readonly set: ReadonlySet<string | null>;
}

function storedKeys(file: DashboardFile): StoredKeys {
  const read = new Set<string | null>();
  const set = new Set<string | null>();
  withDashboard(file, (object) => {
    if (!isFormula(object)) return object;
    const reads = readNcalc(object);
    for (const call of reads?.calls ?? []) {
      if (call.name === 'getvalue') read.add(keyOf(call));
      if (call.name === 'setvalue') set.add(keyOf(call));
    }
    if (reads === null) {
      const text = `${object.PreExpression ?? ''}\n${object.Expression ?? ''}`;
      if (/getvalue/i.test(text)) read.add(null);
      if (/setvalue/i.test(text)) set.add(null);
    }
    return object;
  });
  return { read, set };
}

function meets(key: string | null, keys: ReadonlySet<string | null>): boolean {
  return key === null ? keys.size > 0 : keys.has(key) || keys.has(null);
}

function keyOf({ args }: FormulaCall): string | null {
  const [key] = args;
  return key?.kind === 'string' ? key.value : null;
}

function isLiteral({ kind }: FormulaCall['args'][number]): boolean {
  return ['string', 'integer', 'decimal', 'boolean'].includes(kind);
}

function depthOf({ args }: FormulaCall): number | null {
  const [depth] = args;
  if (depth === undefined) return 0;
  return depth.kind === 'integer' ? Number(depth.text) : null;
}

/** Whether a name that starts with `start` can be that of one of the variables. */
function mayName(start: string, variables: readonly string[]): boolean {
  return variables.some((name) => `variable.${name}`.toLowerCase().startsWith(start.toLowerCase()));
}

/** A stored value's key as the name of a variable. */
function nameFor(key: string): string {
  const name = key.replace(/[\]\p{Cc}]/gu, '').trim();
  return name === '' ? 'StoredValue' : name;
}
