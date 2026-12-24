// How the model maps back to the file's JSON (wrappers, invalid values, key order):
// docs/decisions/0005-model-representation.md.
import {
  INVALID_VALUES,
  type BorderStyle,
  type Bindings,
  type Dashboard,
  type DashboardMetadata,
  type DrawableItemProps,
  type InvalidValue,
  type Item,
  type GroupProps,
  type ItemBaseProps,
  type JsonObject,
  type JsonValue,
  type MarginStyle,
  type PaddingStyle,
  type SimHubObject,
} from './dashboard';

/** The text of a `.djson` file, in SimHub's layout (docs/format/package.md). */
export function serializeDjson(dashboard: Dashboard): string {
  return JSON.stringify(
    objectJson(dashboard, {
      Screens: dashboard.Screens?.map((screen) =>
        objectJson(screen, { Items: screen.Items?.map(itemJson) }),
      ),
    }),
  );
}

/** The text of a `.djson.metadata` sidecar, in SimHub's layout (docs/format/package.md). */
export function serializeMetadata(metadata: DashboardMetadata): string {
  // Newlines inside strings are escaped by JSON.stringify, so every \n here is layout.
  return JSON.stringify(objectJson(metadata, {}), null, 2).replaceAll('\n', '\r\n');
}

// Only the keys the item's kind declares hold model nodes; on other kinds a key with the same name
// is undeclared and stays raw JSON.
function itemJson(item: Item): JsonObject {
  switch (item.kind) {
    case 'Opaque':
      return objectJson(item.props, {});
    case 'Layer':
      return objectJson(item.props, {
        ...itemBaseJson(item.props),
        Childrens: item.props.Childrens?.map(itemJson),
      });
    case 'GroupItem':
      return objectJson(item.props, groupJson(item.props));
    case 'ButtonItem':
      return objectJson(item.props, {
        ...groupJson(item.props),
        SimulatedKeyV2: item.props.SimulatedKeyV2 && objectJson(item.props.SimulatedKeyV2, {}),
      });
    case 'TextItem':
      return objectJson(item.props, {
        ...drawableJson(item.props),
        TextPadding: item.props.TextPadding && withBindingsJson(item.props.TextPadding),
      });
    case 'RectangleItem':
    case 'EllipseItem':
    case 'ImageItem':
    case 'GradientItem':
    case 'LinearGaugeItem':
    case 'ArcGaugeItem':
    case 'WidgetItem':
      return objectJson(item.props, drawableJson(item.props));
  }
}

function groupJson(props: GroupProps<string>): Partial<Record<string, JsonValue>> {
  return {
    ...drawableJson(props),
    GroupPadding: props.GroupPadding && withBindingsJson(props.GroupPadding),
    ChildsMargin: props.ChildsMargin && withBindingsJson(props.ChildsMargin),
    Childrens: props.Childrens?.map(itemJson),
  };
}

function itemBaseJson(props: ItemBaseProps<string>): Partial<Record<string, JsonValue>> {
  return { Bindings: props.Bindings && bindingsJson(props.Bindings) };
}

function drawableJson(props: DrawableItemProps<string>): Partial<Record<string, JsonValue>> {
  return {
    ...itemBaseJson(props),
    BorderStyle: props.BorderStyle && withBindingsJson(props.BorderStyle),
  };
}

function withBindingsJson(value: BorderStyle | PaddingStyle | MarginStyle): JsonObject {
  return objectJson(value, { Bindings: value.Bindings && bindingsJson(value.Bindings) });
}

function bindingsJson(bindings: Bindings): JsonObject {
  return objectJson(
    bindings,
    Object.fromEntries(
      Object.entries(bindings).map(([key, binding]) => [key, objectJson(binding.props, {})]),
    ),
  );
}

/**
 * `value` as JSON: the values in `replaced` stand in for the keys that hold model wrappers, every
 * other key is copied, and the invalid values recorded at import are put back.
 */
function objectJson(value: SimHubObject, replaced: Partial<Record<string, JsonValue>>): JsonObject {
  const entries: [string, unknown][] = Object.entries(value);
  const written = entries.map(([key, child]): [string, JsonValue] => [
    key,
    Object.hasOwn(replaced, key) ? (replaced[key] ?? plainJson(child)) : plainJson(child),
  ]);
  // docs/format/simhub-item-model.md: `$type` must be the first key.
  const typeFirst = [
    ...written.filter(([key]) => key === '$type'),
    ...written.filter(([key]) => key !== '$type'),
  ];
  // fromEntries defines own properties, so a "__proto__" key from the file stays a plain key.
  return Object.fromEntries(withInvalidValues(typeFirst, value[INVALID_VALUES] ?? []));
}

function plainJson(value: unknown): JsonValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (Array.isArray(value)) return value.map(plainJson);
  if (typeof value === 'object') return objectJson(value, {});
  throw new Error(`Invariant: the model holds a ${typeof value}, which is not JSON`);
}

/** Puts each invalid value back after the key it followed, unless the key has a value again. */
function withInvalidValues(
  entries: [string, JsonValue][],
  invalid: InvalidValue[],
): [string, JsonValue][] {
  const present = new Set(entries.map(([key]) => key));
  const pending = invalid.filter((record) => !present.has(record.key));
  const result: [string, JsonValue][] = [];
  const write = (key: string, value: JsonValue): void => {
    result.push([key, value]);
    writeFollowers(key);
  };
  const writeFollowers = (key: string | null): void => {
    for (const record of pending.filter((candidate) => candidate.precedingKey === key)) {
      pending.splice(pending.indexOf(record), 1);
      write(record.key, record.value);
    }
  };

  writeFollowers(null);
  for (const [key, value] of entries) write(key, value);
  for (let record = pending.shift(); record !== undefined; record = pending.shift()) {
    write(record.key, record.value);
  }
  return result;
}
