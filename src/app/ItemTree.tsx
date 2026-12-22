import { UnstyledButton } from '@mantine/core';
import type { Item } from '../model/dashboard';
import { bindingCount, childItems, itemName, itemType, keyProperties } from './item-summary';

interface Props {
  items: Item[];
  label: string;
  /** The selected item's path (indices joined by `.`), null for none. */
  selected: string | null;
  onSelect: (path: string) => void;
}

export function ItemTree({ items, label, selected, onSelect }: Props) {
  if (items.length === 0) return <p>This screen has no items.</p>;
  return (
    <ul aria-label={label} style={{ fontFamily: 'monospace' }}>
      {items.map((item, index) => (
        <ItemNode
          key={index}
          item={item}
          path={String(index)}
          selected={selected}
          onSelect={onSelect}
        />
      ))}
    </ul>
  );
}

function ItemNode({
  item,
  path,
  selected,
  onSelect,
}: {
  item: Item;
  path: string;
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const name = itemName(item);
  const bindings = bindingCount(item);
  const children = childItems(item);
  const isSelected = path === selected;
  const label = name === undefined ? '(unnamed)' : `"${name}"`;
  return (
    <li>
      <UnstyledButton
        aria-label={`${itemType(item)} ${label}`}
        aria-pressed={isSelected}
        onClick={() => {
          onSelect(path);
        }}
        ff="monospace"
        bg={isSelected ? 'var(--mantine-color-blue-light)' : undefined}
      >
        <strong>{itemType(item)}</strong>
      </UnstyledButton>{' '}
      {label}
      {keyProperties(item).map((property) => (
        <span key={property}> · {property}</span>
      ))}
      {bindings !== null && bindings > 0 && (
        <span>
          {' '}
          · {bindings} {bindings === 1 ? 'binding' : 'bindings'}
        </span>
      )}
      {children.length > 0 && (
        <ul>
          {children.map((child, index) => (
            <ItemNode
              key={index}
              item={child}
              path={`${path}.${String(index)}`}
              selected={selected}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
