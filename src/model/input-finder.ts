// Where formulas live and how variables are scoped: docs/format/simhub-item-model.md, "Where
// formulas live".

import { isContainer, isGroup } from './containers';
import {
  undefinedVariable,
  unknownDriverField,
  unknownFunction,
  wrongArgumentCount,
} from '../formula/formula-messages';
import { acceptsArgumentCount, findFormulaFunction } from '../formula/function-table';
import { normaliseInputName } from '../formula/inputs';
import { driverFieldNames, driverSectorSeriesNames } from '../formula/leaderboard-functions';
import { parseFormula } from '../formula/parse-formula';
import { standardInputs, type StandardInputType } from '../formula/standard-inputs';
import type { FormulaNode } from '../formula/syntax';
import type {
  Bindings,
  DashboardFile,
  DashboardPackage,
  DashboardVariables,
  Formula,
  Item,
} from './dashboard';

export interface ItemStep {
  /** Index in the screen's `Items` or the container's `Childrens`. */
  index: number;
  name: string | null;
}

export type FormulaPlace =
  /** `property` is the bound key, prefixed by its sub-object (`BorderStyle.BorderColor`). */
  | { kind: 'binding'; property: string }
  | { kind: 'screen'; property: 'ScreenEnabledExpression' | 'OverlayTriggerExpression' }
  | { kind: 'dashboard variable'; name: string }
  /** A variable a `WidgetItem` passes to its widget; `items` ends with that widget item. */
  | { kind: 'widget variable'; name: string };

export interface FormulaLocation {
  /** The `.djson` file name, e.g. `Setting.djson`. */
  file: string;
  /** Null for dashboard variables. */
  screen: { index: number; name: string | null } | null;
  /** From the screen's top-level item down to the item holding the formula. */
  items: ItemStep[];
  place: FormulaPlace;
}

export interface FormulaUse {
  location: FormulaLocation;
  /** Zero-based offset in the expression. */
  position: number;
}

export interface InputUse {
  /** Normalised (`normaliseInputName`), e.g. `DataCorePlugin.GameData.SpeedKmh`. */
  name: string;
  type: StandardInputType | 'unknown';
  uses: FormulaUse[];
}

/** A dashboard variable read in one file (each `.djson` has its own variables). */
export interface VariableUse {
  file: string;
  /** Without `variable.`; spelled as declared, else as first passed or read. */
  name: string;
  declared: boolean;
  /** The widget variables of every `WidgetItem` that passes it to this file. */
  passedBy: FormulaLocation[];
  reads: FormulaUse[];
}

export interface LeaderboardUse {
  /** The function name, lowercased, e.g. `driverbestlap`. */
  name: string;
  uses: FormulaUse[];
}

export interface HardwareCall {
  /** Lowercased, e.g. `getcontrollerbuttonstate`. */
  name: string;
  /** Source text of each argument. */
  arguments: string[];
  /** True when every argument is a literal, so the call always asks for the same value. */
  constantArguments: boolean;
  uses: FormulaUse[];
}

export type FormulaProblemKind =
  | 'syntax error'
  | 'unknown function'
  | 'wrong argument count'
  | 'unknown driver field'
  | 'undefined variable'
  | 'unused widget variable'
  | 'javascript';

export interface FormulaProblem {
  kind: FormulaProblemKind;
  message: string;
  location: FormulaLocation;
  /** Null when the problem is not at a point of an expression. */
  position: number | null;
}

export interface DashboardInputs {
  inputs: InputUse[];
  /** `prop(…)` calls whose name is computed, so the input they read is not known. */
  dynamicInputs: FormulaUse[];
  variables: VariableUse[];
  leaderboard: LeaderboardUse[];
  hardware: HardwareCall[];
  problems: FormulaProblem[];
}

interface FormulaSite {
  location: FormulaLocation;
  formula: Formula | undefined;
}

interface VariablePass {
  target: string;
  name: string;
  location: FormulaLocation;
}

const inputTypes = new Map(standardInputs.map((input) => [input.fullName, input.type]));
const driverFields = new Set(driverFieldNames);
const driverSectorSeries = new Set(driverSectorSeriesNames);
const subObjectKeys = ['BorderStyle', 'TextPadding', 'GroupPadding', 'ChildsMargin'] as const;

/** Lists every input, variable and special call the package's formulas use, and their problems. */
export function findDashboardInputs(dashboardPackage: DashboardPackage): DashboardInputs {
  const files = [dashboardPackage.main, ...dashboardPackage.widgets];
  const fileNames = new Map(files.map((file) => [file.fileName.toLowerCase(), file.fileName]));
  const sites: FormulaSite[] = [];
  const declared = new Map<string, string>();
  const passes: VariablePass[] = [];
  for (const file of files) {
    collectFile(file, sites, passes);
    for (const variable of variableList(file.dashboard.Variables)) {
      declared.set(variableKey(file.fileName, variable.name), variable.name);
    }
  }

  const finder = new Finder();
  for (const site of sites) finder.analyse(site);

  const variables: VariableUse[] = [];
  for (const [key, reads] of finder.variableReads) {
    const file = reads[0]?.file ?? '';
    const passedBy = passes.filter(
      (pass) => fileNames.get(pass.target) === file && variableKey(file, pass.name) === key,
    );
    const declaredName = declared.get(key);
    const name = declaredName ?? passedBy[0]?.name ?? reads[0]?.name ?? '';
    if (declaredName === undefined && passedBy.length === 0) {
      for (const read of reads) {
        finder.problems.push({
          kind: 'undefined variable',
          message: undefinedVariable(`variable.${read.name}`, file),
          location: read.use.location,
          position: read.use.position,
        });
      }
    }
    variables.push({
      file,
      name,
      declared: declaredName !== undefined,
      passedBy: passedBy.map((pass) => pass.location),
      reads: reads.map((read) => read.use),
    });
  }
  const fileOrder = new Map(files.map((file, index) => [file.fileName, index]));
  variables.sort(
    (a, b) =>
      (fileOrder.get(a.file) ?? 0) - (fileOrder.get(b.file) ?? 0) ||
      compare(a.name.toLowerCase(), b.name.toLowerCase()),
  );

  for (const pass of passes) {
    const target = fileNames.get(pass.target);
    if (target !== undefined && !finder.variableReads.has(variableKey(target, pass.name))) {
      finder.problems.push({
        kind: 'unused widget variable',
        message: `${pass.name} is passed to ${target}, which never reads variable.${pass.name}`,
        location: pass.location,
        position: null,
      });
    }
  }

  return {
    inputs: [...finder.inputs]
      .sort(([a], [b]) => compare(a, b))
      .map(([name, uses]) => ({
        name,
        type: inputTypes.get(name) ?? 'unknown',
        uses,
      })),
    dynamicInputs: finder.dynamicInputs,
    variables,
    leaderboard: [...finder.leaderboard]
      .sort(([a], [b]) => compare(a, b))
      .map(([name, uses]) => ({ name, uses })),
    hardware: [...finder.hardware.values()].sort(
      (a, b) => compare(a.name, b.name) || compare(a.arguments.join('\0'), b.arguments.join('\0')),
    ),
    problems: finder.problems,
  };
}

/** The names a formula of `fileName` can read as `[variable.…]`: its own and those passed to it. */
export function readableVariables(dashboardPackage: DashboardPackage, fileName: string): string[] {
  const files = [dashboardPackage.main, ...dashboardPackage.widgets];
  const passes: VariablePass[] = [];
  for (const file of files) collectFile(file, [], passes);
  const own = files.find((file) => file.fileName === fileName)?.dashboard.Variables;
  return [
    ...variableList(own).map((variable) => variable.name),
    ...passes.filter((pass) => pass.target === fileName.toLowerCase()).map((pass) => pass.name),
  ];
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function variableKey(file: string, name: string): string {
  return `${file}\0${name.toLowerCase()}`;
}

function variableList(variables: DashboardVariables | undefined) {
  return (variables?.DashboardVariables ?? []).map((variable) => ({
    name: variable.VariableName ?? '',
    formula: variable.ValueExpression,
  }));
}

function collectFile(file: DashboardFile, sites: FormulaSite[], passes: VariablePass[]): void {
  const { dashboard, fileName } = file;
  for (const variable of variableList(dashboard.Variables)) {
    sites.push({
      location: {
        file: fileName,
        screen: null,
        items: [],
        place: { kind: 'dashboard variable', name: variable.name },
      },
      formula: variable.formula,
    });
  }
  for (const [index, screen] of (dashboard.Screens ?? []).entries()) {
    const screenRef = { index, name: screen.Name ?? null };
    for (const property of ['ScreenEnabledExpression', 'OverlayTriggerExpression'] as const) {
      sites.push({
        location: {
          file: fileName,
          screen: screenRef,
          items: [],
          place: { kind: 'screen', property },
        },
        formula: screen[property],
      });
    }
    const walk = (items: Item[] | undefined, path: ItemStep[]): void => {
      for (const [itemIndex, item] of (items ?? []).entries()) {
        if (item.kind === 'Opaque') continue;
        const name = item.props.Name;
        const itemPath = [...path, { index: itemIndex, name: name ?? null }];
        const at = (place: FormulaPlace): FormulaLocation => ({
          file: fileName,
          screen: screenRef,
          items: itemPath,
          place,
        });
        const addBindings = (bindings: Bindings | undefined, prefix: string) => {
          for (const [property, binding] of Object.entries(bindings ?? {})) {
            if (binding.kind === 'Opaque') continue;
            sites.push({
              location: at({ kind: 'binding', property: prefix + property }),
              formula: binding.props.Formula,
            });
          }
        };
        addBindings(item.props.Bindings, '');
        for (const key of subObjectKeys) {
          addBindings(subObject(item, key)?.Bindings, `${key}.`);
        }
        if (item.kind === 'WidgetItem') {
          for (const variable of variableList(item.props.Variables)) {
            const location = at({ kind: 'widget variable', name: variable.name });
            sites.push({ location, formula: variable.formula });
            const target = item.props.FileName;
            if (target)
              passes.push({ target: target.toLowerCase(), name: variable.name, location });
          }
        }
        if (isContainer(item)) {
          walk(item.props.Childrens, itemPath);
        }
      }
    };
    walk(screen.Items, []);
  }
}

function subObject(
  item: Exclude<Item, { kind: 'Opaque' }>,
  key: (typeof subObjectKeys)[number],
): { Bindings?: Bindings } | undefined {
  if (item.kind === 'Layer') return undefined;
  switch (key) {
    case 'BorderStyle':
      return item.props.BorderStyle;
    case 'TextPadding':
      return item.kind === 'TextItem' ? item.props.TextPadding : undefined;
    case 'GroupPadding':
      return isGroup(item) ? item.props.GroupPadding : undefined;
    case 'ChildsMargin':
      return isGroup(item) ? item.props.ChildsMargin : undefined;
  }
}

function isConstant(node: FormulaNode): boolean {
  switch (node.kind) {
    case 'integer':
    case 'decimal':
    case 'date':
    case 'boolean':
    case 'string':
      return true;
    case 'unary':
      return (
        node.operator === '-' &&
        (node.operand.kind === 'integer' || node.operand.kind === 'decimal')
      );
    default:
      return false;
  }
}

class Finder {
  readonly inputs = new Map<string, FormulaUse[]>();
  readonly dynamicInputs: FormulaUse[] = [];
  readonly variableReads = new Map<string, { file: string; name: string; use: FormulaUse }[]>();
  readonly leaderboard = new Map<string, FormulaUse[]>();
  readonly hardware = new Map<string, HardwareCall>();
  readonly problems: FormulaProblem[] = [];

  analyse({ location, formula }: FormulaSite): void {
    const source = formula?.Expression;
    if (source === undefined || source.trim() === '') return;
    if (formula?.Interpreter === 1) {
      this.problem('javascript', 'JavaScript formulas are not supported', location, null);
      return;
    }
    const parsed = parseFormula(source);
    if ('error' in parsed) {
      this.problem('syntax error', parsed.error.message, location, parsed.error.position);
      return;
    }
    this.visit(parsed.tree, source, location);
  }

  private problem(
    kind: FormulaProblemKind,
    message: string,
    location: FormulaLocation,
    position: number | null,
  ): void {
    this.problems.push({ kind, message, location, position });
  }

  private visit(node: FormulaNode, source: string, location: FormulaLocation): void {
    switch (node.kind) {
      case 'parameter':
        this.read(node.name, { location, position: node.position });
        return;
      case 'unary':
        this.visit(node.operand, source, location);
        return;
      case 'binary':
        this.visit(node.left, source, location);
        this.visit(node.right, source, location);
        return;
      case 'conditional':
        this.visit(node.condition, source, location);
        this.visit(node.whenTrue, source, location);
        this.visit(node.whenFalse, source, location);
        return;
      case 'call':
        this.call(node, source, location);
        for (const arg of node.args) this.visit(arg, source, location);
        return;
      default:
        return;
    }
  }

  private call(
    node: Extract<FormulaNode, { kind: 'call' }>,
    source: string,
    location: FormulaLocation,
  ): void {
    const use = { location, position: node.position };
    const name = node.name.toLowerCase();
    const entry = findFormulaFunction(name);
    if (!entry) {
      this.problem('unknown function', unknownFunction(node.name), location, node.position);
      return;
    }
    if (!acceptsArgumentCount(entry.counts, node.args.length)) {
      this.problem(
        'wrong argument count',
        wrongArgumentCount(node.name, entry.counts, node.args.length),
        location,
        node.position,
      );
      return;
    }
    if (entry.match === 'prefix') {
      const fields = entry.name === 'driversector' ? driverSectorSeries : driverFields;
      if (!fields.has(name.slice(entry.name.length))) {
        this.problem(
          'unknown driver field',
          unknownDriverField(node.name),
          location,
          node.position,
        );
        return;
      }
    }
    switch (entry.family) {
      case 'leaderboard':
        push(this.leaderboard, name, use);
        return;
      case 'hardware/system': {
        const args = node.argumentRanges.map((range) => source.slice(range.start, range.end));
        const key = [name, ...args].join('\0');
        const call = this.hardware.get(key) ?? {
          name,
          arguments: args,
          constantArguments: node.args.every(isConstant),
          uses: [],
        };
        call.uses.push(use);
        this.hardware.set(key, call);
        return;
      }
      default:
        if (name !== 'prop') return;
        if (node.args[0]?.kind === 'string') this.read(node.args[0].value, use);
        else this.dynamicInputs.push(use);
    }
  }

  private read(name: string, use: FormulaUse): void {
    if (/^variable\./i.test(name)) {
      const variable = name.slice('variable.'.length);
      const key = variableKey(use.location.file, variable);
      const reads = this.variableReads.get(key) ?? [];
      reads.push({ file: use.location.file, name: variable, use });
      this.variableReads.set(key, reads);
      return;
    }
    push(this.inputs, normaliseInputName(name), use);
  }
}

function push<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
