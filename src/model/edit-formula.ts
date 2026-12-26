// Adding, changing and removing the formula of one property, keeping every other key and the key
// order (docs/decisions/0005-model-representation.md).
import {
  ADDED_BINDING,
  INVALID_VALUES,
  type Binding,
  type Bindings,
  type Item,
  type SimHubObject,
} from './dashboard';

/** Marks a `Bindings` map or a sub-object made here, so that removing its last formula removes it. */
const CREATED = Symbol('createdForFormula');

const SUB_OBJECTS = new Set(['BorderStyle', 'TextPadding', 'GroupPadding', 'ChildsMargin']);

type Created<T> = T & { [CREATED]?: true };
type Owner = Created<SimHubObject & { Bindings?: Bindings }>;

let lastBinding = 0;

/** `property` is a key of the item, or of a sub-object of it (`BorderStyle.BorderColor`). */
export function formulaBinding(item: Item, property: string): Binding | undefined {
  if (item.kind === 'Opaque') return undefined;
  const { parent, name } = split(property);
  const bindings = ownerOf(item.props, parent)?.Bindings;
  return bindings !== undefined && Object.hasOwn(bindings, name) ? bindings[name] : undefined;
}

/**
 * The item with `expression` as the formula of `property`, adding a `Mode` 2 binding when it has
 * none; the item itself when nothing changes.
 */
export function withFormula<I extends Item>(item: I, property: string, expression: string): I {
  if (item.kind === 'Opaque') return item;
  const binding = formulaBinding(item, property);
  let next: Binding;
  if (binding === undefined) {
    next = {
      kind: 'Formula',
      props: { Formula: { Expression: expression }, Mode: 2 },
      [ADDED_BINDING]: ++lastBinding,
    };
  } else {
    if (binding.kind === 'Opaque' || binding.props.Formula?.Expression === expression) return item;
    const Formula = { ...binding.props.Formula, Expression: expression };
    next =
      binding.kind === 'Formula'
        ? { ...binding, props: { ...binding.props, Formula } }
        : { ...binding, props: { ...binding.props, Formula } };
  }
  return withBinding(item, property, next);
}

/**
 * The item with `code` as the `FormatString` of the formula of `property`, without the key when
 * `code` is empty; the item itself when nothing changes or it has no such formula.
 */
export function withFormatString<I extends Item>(item: I, property: string, code: string): I {
  const binding = formulaBinding(item, property);
  if (binding?.kind !== 'Formula' || (binding.props.FormatString ?? '') === code) return item;
  const props =
    code === '' ? without(binding.props, 'FormatString') : { ...binding.props, FormatString: code };
  return withBinding(item, property, { ...binding, props });
}

/** The item with `binding` in place of the one of `property`, or added. */
export function withBinding<I extends Item>(item: I, property: string, binding: Binding): I {
  if (item.kind === 'Opaque') return item;
  const { parent, name } = split(property);
  const owner: Owner = ownerOf(item.props, parent) ?? created<SimHubObject>({});
  const bindings: Bindings = owner.Bindings ?? created<Bindings>({});
  return withOwner(item, parent, { ...owner, Bindings: { ...bindings, [name]: binding } });
}

/** The item without the binding of `property`; the item itself when it has none. */
export function withoutFormula<I extends Item>(item: I, property: string): I {
  if (formulaBinding(item, property) === undefined) return item;
  const { parent, name } = split(property);
  const owner = ownerOf(item.props, parent);
  if (owner?.Bindings === undefined) return item;
  const bindings: Created<Bindings> = without(owner.Bindings, name);
  const nextOwner: Owner =
    bindings[CREATED] === true && isEmpty(bindings)
      ? without(owner, 'Bindings')
      : { ...owner, Bindings: bindings };
  if (parent !== null && nextOwner[CREATED] === true && isEmpty(nextOwner)) {
    return { ...item, props: without(item.props, parent) };
  }
  return withOwner(item, parent, nextOwner);
}

function created<T extends object>(object: Created<T>): Created<T> {
  object[CREATED] = true;
  return object;
}

function split(property: string): { parent: string | null; name: string } {
  const dot = property.indexOf('.');
  const parent = property.slice(0, Math.max(0, dot));
  return SUB_OBJECTS.has(parent)
    ? { parent, name: property.slice(dot + 1) }
    : { parent: null, name: property };
}

function ownerOf(props: object, parent: string | null): Owner | undefined {
  const owner: unknown = parent === null ? props : Reflect.get(props, parent);
  return typeof owner === 'object' && owner !== null ? owner : undefined;
}

function withOwner<I extends Item>(item: I, parent: string | null, owner: object): I {
  return {
    ...item,
    props: parent === null ? owner : { ...item.props, [parent]: owner },
  };
}

function isEmpty(object: SimHubObject): boolean {
  return Object.keys(object).length === 0 && (object[INVALID_VALUES]?.length ?? 0) === 0;
}

/**
 * Invalid values recorded at import stay, the one of `key` included: a key added over it goes away
 * again here, and export writes the file's value back.
 */
function without<T extends SimHubObject>(object: T, key: string): T {
  const copy: T & SimHubObject = { ...object };
  const keys = Object.keys(copy);
  const previous = keys[keys.indexOf(key) - 1] ?? null;
  Reflect.deleteProperty(copy, key);
  const records = copy[INVALID_VALUES];
  // With a record of its own, the key comes back, and what followed it still does.
  if (records !== undefined && !records.some((record) => record.key === key)) {
    copy[INVALID_VALUES] = records.map((record) =>
      record.precedingKey === key ? { ...record, precedingKey: previous } : record,
    );
  }
  return copy;
}
