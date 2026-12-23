import { Box, Group, Text, Tree, useTree, type TreeNodeData } from '@mantine/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Item } from '../model/dashboard';
import { itemBindings } from './item-bindings';
import { childItems, itemName, itemType } from './item-summary';
import { itemAtPath } from './problem-item';

/** A selection; a new object asks for the item to be revealed again. */
export interface ItemSelection {
  /** The item's path: its file-order indices joined by `.`. */
  readonly path: string;
}

interface Props {
  items: Item[];
  label: string;
  selection: ItemSelection | null;
  onSelect: (path: string) => void;
}

const ICONS: Record<Item['kind'], string> = {
  TextItem: 'T',
  RectangleItem: '▭',
  EllipseItem: '◯',
  ImageItem: '▧',
  Layer: '❏',
  GroupItem: '▣',
  GradientItem: '◧',
  LinearGaugeItem: '▰',
  WidgetItem: '❖',
  Opaque: '?',
};

/**
 * The items front to back, the reverse of file order, with containers collapsed until opened.
 * Paths stay file-order indices.
 */
export function ItemTree({ items, label, selection, onSelect }: Props) {
  const data = useMemo(() => treeNodes(items, ''), [items]);
  const path = selection?.path ?? null;
  const [expandedState, setExpandedState] = useState<Record<string, boolean>>({});
  const tree = useTree({
    selectedState: path === null ? [] : [path],
    expandedState,
    onExpandedStateChange: setExpandedState,
  });
  const root = useRef<HTMLUListElement>(null);

  // Opens the containers of a new selection, while rendering rather than in an effect.
  const [revealed, setRevealed] = useState<ItemSelection | null>(null);
  if (selection !== revealed) {
    setRevealed(selection);
    if (selection !== null) {
      const ancestors = ancestorPaths(selection.path);
      setExpandedState((previous) => ({
        ...previous,
        ...Object.fromEntries(ancestors.map((ancestor) => [ancestor, true])),
      }));
    }
  }

  useEffect(() => {
    if (selection === null) return;
    const frame = requestAnimationFrame(() => {
      root.current
        ?.querySelector(`[role="treeitem"][data-value="${selection.path}"] > div`)
        ?.scrollIntoView({ block: 'nearest' });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [selection]);

  if (items.length === 0) return <Text size="sm">This screen has no items.</Text>;
  return (
    <Tree
      ref={root}
      aria-label={label}
      data={data}
      tree={tree}
      expandOnClick={false}
      levelOffset="md"
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || !(event.target instanceof HTMLElement)) return;
        const value = event.target.dataset['value'];
        if (value !== undefined) onSelect(value);
      }}
      renderNode={({ node, expanded, hasChildren, selected, elementProps }) => {
        const item = itemAtPath(items, node.value);
        if (item === undefined) return null;
        return (
          <Group
            {...elementProps}
            gap={6}
            wrap="nowrap"
            py={2}
            pr={6}
            bg={selected ? 'var(--mantine-primary-color-light)' : undefined}
            style={{ ...elementProps.style, cursor: 'pointer', borderRadius: 4 }}
            onClick={(event) => {
              elementProps.onClick(event);
              onSelect(node.value);
            }}
          >
            <Box
              component="span"
              w={14}
              ta="center"
              c="dimmed"
              aria-hidden
              data-testid={hasChildren ? 'toggle' : undefined}
              style={{ flexShrink: 0 }}
              onClick={(event) => {
                if (!hasChildren) return;
                event.stopPropagation();
                tree.toggleExpanded(node.value);
              }}
            >
              {hasChildren ? (expanded ? '▾' : '▸') : ''}
            </Box>
            <ItemRow item={item} />
          </Group>
        );
      }}
    />
  );
}

function ItemRow({ item }: { item: Item }) {
  const type = itemType(item);
  return (
    <>
      <Box component="span" w={16} ta="center" c="dimmed" style={{ flexShrink: 0 }}>
        <span role="img" aria-label={type} title={type}>
          {ICONS[item.kind]}
        </span>
      </Box>
      <Text size="sm" truncate style={{ flex: 1 }}>
        {itemName(item) ?? '(unnamed)'}
        {item.kind === 'Opaque' && (
          <Text span size="xs" c="yellow">
            {' '}
            {type}
          </Text>
        )}
      </Text>
      {itemBindings(item).length > 0 && (
        <Text span size="sm" c="violet.4" fs="italic" role="img" aria-label="has formulas">
          ƒ
        </Text>
      )}
    </>
  );
}

function ancestorPaths(path: string): string[] {
  const segments = path.split('.');
  return segments.slice(1).map((_, i) => segments.slice(0, i + 1).join('.'));
}

function treeNodes(items: readonly Item[], prefix: string): TreeNodeData[] {
  return items
    .map((item, index) => {
      const path = `${prefix}${String(index)}`;
      const children = treeNodes(childItems(item), `${path}.`);
      return { value: path, label: itemName(item), ...(children.length > 0 && { children }) };
    })
    .reverse();
}
