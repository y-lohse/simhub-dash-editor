import type { JsonValue, OpaqueItem } from '../model/dashboard';
import type { BindingMode, ItemBinding } from './item-bindings';

/** How the panel names the raw binding of `property` of an item of an unknown type. */
export function unsupportedBinding(item: OpaqueItem, property: string): ItemBinding {
  const binding = member(member(item.props, 'Bindings'), property);
  const formula = member(binding, 'Formula');
  const expression = member(formula, 'Expression');
  return {
    property,
    mode: mode(member(binding, 'Mode'), member(formula, 'Interpreter') ?? 0),
    formula: typeof expression === 'string' ? expression : null,
  };
}

function mode(mode: JsonValue | undefined, interpreter: JsonValue): BindingMode {
  if (interpreter === 1) return 'JavaScript (unsupported)';
  if (interpreter !== 0) return 'unknown';
  if (mode === 2) return 'formula';
  return mode === 4 ? 'colour scale' : 'unknown';
}

function member(value: JsonValue | undefined, key: string): JsonValue | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value[key]
    : undefined;
}
