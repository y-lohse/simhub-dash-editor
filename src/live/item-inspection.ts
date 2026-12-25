import type { FormulaValue } from '../formula/values';
import type { DashboardFile, ItemId } from '../model/dashboard';
import { fileIdentity } from '../model/file-identity';
import type { LiveValue } from './convert-result';
import type { BindingState, LiveState } from './live-state';

/** An item of the screen `computeScreen` computes, located as the live state keys it. */
export interface ItemLocation {
  readonly fileName: string;
  /** The screen's index in the file's `Screens`. */
  readonly screenIndex: number;
  /** As `screenIdentity` names it. */
  readonly screen: string;
  /** The item's path, as in `LiveScreen.widgets` (`4.2`). */
  readonly path: string;
  /** The ids of the item's containers, the outermost first, then its own. */
  readonly ids: readonly (ItemId | undefined)[];
}

/**
 * `identity` as `screenIdentity` names the screen, so that its state goes where it goes, also when
 * the file is renamed.
 */
export function screenKey(fileName: string, identity: string): string {
  return ownKey(fileName, identity);
}

/** Only a place needs the file's name: an identity (`#4`) is of one thing in all files. */
export function ownKey(fileName: string, identity: string): string {
  return identity.startsWith('#') ? `/${identity}` : `${fileName}/${identity}`;
}

/** The state of a variable the item whose key is `item` passes, named by its identity. */
export function passedKey(item: string, identity: string): string {
  return `${item}/Variables/${identity}`;
}

/** The state of the widget the item whose key is `item` shows. */
export function widgetKey(item: string, file: DashboardFile): string {
  return `${item}/${fileIdentity(file)}`;
}

/**
 * The state of an item goes by its id, so that it follows the item to another place; without an id,
 * by the place. `copies` names the extra copies of layers it is in (`copyKey`), empty for the
 * original; a path has them already.
 */
export function itemKey(
  id: ItemId | undefined,
  screen: string,
  path: string,
  copies: string,
): string {
  return id === undefined ? `${screen}/${path}` : `#${String(id)}${copies}`;
}

/** The `copies` of the items in copy `copy` of the layer whose own key is `layer`. */
export function copyKey(layer: string, copy: number): string {
  return `@${String(copy)}${layer}`;
}

export function bindingKey(item: string, property: string): string {
  return `${item}/${property}`;
}

/** What a binding's last computation gave. */
export interface BindingResult {
  /** The formula's result; undefined when it failed. */
  readonly result?: FormulaValue;
  /** The value the property has, kept from an earlier frame when the binding fails. */
  readonly value?: LiveValue;
  readonly problems: readonly string[];
  readonly failure?: BindingState['failure'];
  readonly format?: string;
}

/**
 * The last computation of the item's binding of `property` (with its sub-object, as in
 * `BindingProblem.property`); null when it never computed.
 */
export function bindingResult(
  state: LiveState,
  location: ItemLocation,
  property: string,
): BindingResult | null {
  const { fileName, screen, path, ids } = location;
  const item = itemKey(ids.at(-1), screenKey(fileName, screen), path, '');
  const binding = state.bindings.get(bindingKey(item, property));
  if (binding === undefined) return null;
  const { result, last: value, problems, failure, format } = binding;
  return {
    result,
    value,
    problems,
    ...(failure && { failure }),
    ...(format !== undefined && { format }),
  };
}

/** The refresh limit keeping the item from computing on the last frame, outermost first. */
export type RefreshHold = 'screen' | 'container' | 'item';

export interface RefreshStatus {
  /** Whether the item, a container of it or its screen has a refresh limit. */
  readonly limited: boolean;
  readonly keptBy: RefreshHold | null;
}

/** Whether a refresh limit applies to the item, and which one kept it on the last frame. */
export function refreshStatus(state: LiveState, location: ItemLocation): RefreshStatus {
  const screen = screenKey(location.fileName, location.screen);
  const segments = location.path.split('.');
  const keys: [RefreshHold, string][] = [
    ['screen', screen],
    ...segments.map((_, i): [RefreshHold, string] => [
      i === segments.length - 1 ? 'item' : 'container',
      itemKey(location.ids[i], screen, segments.slice(0, i + 1).join('.'), ''),
    ]),
  ];
  const limits = keys.flatMap(([hold, key]) => {
    const refresh = state.refreshes.get(key);
    return refresh === undefined ? [] : [{ hold, skipped: refresh.skipped }];
  });
  return {
    limited: limits.length > 0,
    keptBy: limits.find((limit) => limit.skipped > 0)?.hold ?? null,
  };
}
