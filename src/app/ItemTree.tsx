import type { Item } from '../model/dashboard';
import { bindingCount, childItems, itemName, itemType, keyProperties } from './item-summary';

export function ItemTree({ items, label }: { items: Item[]; label: string }) {
  if (items.length === 0) return <p>This screen has no items.</p>;
  return (
    <ul aria-label={label} style={{ fontFamily: 'monospace' }}>
      {items.map((item, index) => (
        <ItemNode key={index} item={item} />
      ))}
    </ul>
  );
}

function ItemNode({ item }: { item: Item }) {
  const name = itemName(item);
  const bindings = bindingCount(item);
  const children = childItems(item);
  return (
    <li>
      <strong>{itemType(item)}</strong> {name === undefined ? '(unnamed)' : `"${name}"`}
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
            <ItemNode key={index} item={child} />
          ))}
        </ul>
      )}
    </li>
  );
}
