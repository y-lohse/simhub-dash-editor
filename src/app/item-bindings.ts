import type { Binding, Bindings, Item } from '../model/dashboard';

/** How SimHub computes a binding, as the inspector names it. */
export type BindingMode = 'formula' | 'colour scale' | 'JavaScript (unsupported)' | 'unknown';

/** One bound property of an item. */
export interface ItemBinding {
  /** With its sub-object when there is one, as in `BindingProblem.property` (`BorderStyle.BorderColor`). */
  readonly property: string;
  readonly mode: BindingMode;
  /** The formula text; null when the binding has none. */
  readonly formula: string | null;
}

/**
 * Every binding of the item: its own, then those of its `BorderStyle`, `TextPadding`,
 * `GroupPadding` and `ChildsMargin`; none for an item the model does not understand.
 */
export function itemBindings(item: Item): ItemBinding[] {
  switch (item.kind) {
    case 'Opaque':
      return [];
    case 'Layer':
      return listed('', item.props.Bindings);
    case 'TextItem':
      return [
        ...listed('', item.props.Bindings),
        ...listed('BorderStyle.', item.props.BorderStyle?.Bindings),
        ...listed('TextPadding.', item.props.TextPadding?.Bindings),
      ];
    case 'GroupItem':
    case 'ButtonItem':
      return [
        ...listed('', item.props.Bindings),
        ...listed('BorderStyle.', item.props.BorderStyle?.Bindings),
        ...listed('GroupPadding.', item.props.GroupPadding?.Bindings),
        ...listed('ChildsMargin.', item.props.ChildsMargin?.Bindings),
      ];
    case 'RectangleItem':
    case 'EllipseItem':
    case 'ImageItem':
    case 'GradientItem':
    case 'LinearGaugeItem':
    case 'ArcGaugeItem':
    case 'WidgetItem':
      return [
        ...listed('', item.props.Bindings),
        ...listed('BorderStyle.', item.props.BorderStyle?.Bindings),
      ];
  }
}

function listed(prefix: string, bindings: Bindings | undefined): ItemBinding[] {
  return Object.entries(bindings ?? {}).map(([property, binding]) => ({
    property: `${prefix}${property}`,
    mode: bindingMode(binding),
    formula: formulaText(binding),
  }));
}

function bindingMode(binding: Binding): BindingMode {
  if (binding.kind === 'Opaque') return 'unknown';
  const interpreter = binding.props.Formula?.Interpreter ?? 0;
  if (interpreter === 1) return 'JavaScript (unsupported)';
  if (interpreter !== 0) return 'unknown';
  return binding.kind === 'ColorGradient' ? 'colour scale' : 'formula';
}

function formulaText(binding: Binding): string | null {
  if (binding.kind === 'Opaque') return null;
  return binding.props.Formula?.Expression ?? null;
}
