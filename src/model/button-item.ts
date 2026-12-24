// What a ButtonItem's image names and action keys mean: docs/format/simhub-item-model.md,
// ButtonItem.
import type { ButtonItem, ButtonItemProps, SimulatedKey } from './dashboard';
import { withSetting, type SettingKey } from './item-settings';

/** Whether the image is one SimHub brings itself, which no dashboard holds. */
export function isLibraryImage(name: string): boolean {
  return name.startsWith('library:');
}

/** The name of the image shown; undefined for none, which SimHub also writes as `None`. */
export function namedImage(name: string | undefined): string | undefined {
  return name === undefined || name === '' || name === 'None' ? undefined : name;
}

/** The kinds of action, the one shown first when a file holds several. */
const ACTIONS = ['simhub', 'input', 'role', 'key'] as const;

export type ButtonAction = 'none' | (typeof ACTIONS)[number];

export function toButtonAction(value: string): ButtonAction {
  return ACTIONS.find((action) => action === value) ?? 'none';
}

/** The keys that name an action, with what SimHub writes in them for none. */
const NAMED = [
  { action: 'simhub', key: 'TriggerAction', blank: 'None' },
  { action: 'input', key: 'TriggerSimHubInputName', blank: '' },
  { action: 'role', key: 'TriggerControlMapperRoleName', blank: '' },
] as const;

/** The actions the button has set, as written or by a formula, in the order of `ACTIONS`. */
export function setActions(props: ButtonItemProps): Exclude<ButtonAction, 'none'>[] {
  const bound = (key: string) => props.Bindings !== undefined && Object.hasOwn(props.Bindings, key);
  const named: Exclude<ButtonAction, 'none'>[] = NAMED.filter(({ key }) => {
    const value = props[key] ?? '';
    return bound(key) || (value !== '' && value !== 'None');
  }).map(({ action }) => action);
  // `SimulateKey` without a key, which SimHub writes on new buttons, stands only on its own.
  const key =
    bound('SimulateKey') ||
    (props.SimulateKey === true &&
      (named.length === 0 || (props.SimulatedKeyV2?.KeyCode ?? 0) > 0));
  return key ? [...named, 'key'] : named;
}

/**
 * The button with `action` as its only one: its own key is kept, the others are cleared as SimHub
 * writes them for none, with their formulas. The item itself when nothing changes.
 */
export function withAction(item: ButtonItem, action: ButtonAction): ButtonItem {
  let next = item;
  for (const { action: own, key, blank } of NAMED) {
    if (own === action) continue;
    next = withoutBinding(next, key);
    // SimHub gives a button without the input name one of its own, so that one is always written.
    if (key !== 'TriggerSimHubInputName' && next.props[key] === undefined) continue;
    if (key === 'TriggerControlMapperRoleName' && next.props[key] === 'None') continue;
    next = withSetting(next, key, blank);
  }
  if (action === 'key') return withSetting(next, 'SimulateKey', true);
  next = withSetting(withoutBinding(next, 'SimulateKey'), 'SimulateKey', false);
  if ((next.props.SimulatedKey ?? 0) !== 0) next = withSetting(next, 'SimulatedKey', 0);
  const stored = next.props.SimulatedKeyV2;
  if (stored === undefined || !holdsKey(stored)) return next;
  const cleared = { ...stored, Win: false, Ctrl: false, Alt: false, Shift: false };
  delete cleared.KeyCode;
  return { ...next, props: { ...next.props, SimulatedKeyV2: cleared } };
}

export type RecordedKey = Required<
  Pick<SimulatedKey, 'KeyCode' | 'Win' | 'Ctrl' | 'Alt' | 'Shift'>
>;

/** The button simulating `key`; the item itself when it already does. */
export function withSimulatedKey(item: ButtonItem, key: RecordedKey): ButtonItem {
  let next = withSetting(item, 'SimulateKey', true);
  if ((next.props.SimulatedKey ?? 0) !== 0) next = withSetting(next, 'SimulatedKey', 0);
  const stored = next.props.SimulatedKeyV2;
  const fields = ['KeyCode', 'Win', 'Ctrl', 'Alt', 'Shift'] as const;
  if (stored !== undefined && fields.every((field) => stored[field] === key[field])) return next;
  // SimHub writes `KeyCode` first; a key already there keeps its place.
  const SimulatedKeyV2 =
    stored?.KeyCode === undefined
      ? Object.assign({ KeyCode: key.KeyCode }, stored, key)
      : { ...stored, ...key };
  return { ...next, props: { ...next.props, SimulatedKeyV2 } };
}

function holdsKey({ KeyCode, Win, Ctrl, Alt, Shift }: SimulatedKey): boolean {
  return KeyCode !== undefined || [Win, Ctrl, Alt, Shift].includes(true);
}

function withoutBinding(item: ButtonItem, key: SettingKey): ButtonItem {
  const { Bindings } = item.props;
  if (Bindings === undefined || !Object.hasOwn(Bindings, key)) return item;
  // A spread keeps the record of invalid values, which `Object.fromEntries` would drop.
  const rest = { ...Bindings };
  Reflect.deleteProperty(rest, key);
  return { ...item, props: { ...item.props, Bindings: rest } };
}
