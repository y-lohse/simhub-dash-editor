import { Box, Group, Text, Tree, useTree, type TreeNodeData } from '@mantine/core';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Item } from '../model/dashboard';
import { itemBindings } from './item-bindings';
import { childItems, itemName, itemType } from './item-summary';
import { itemAtPath } from './problem-item';
import { RenameField } from './RenameField';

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
  onRename: (path: string, name: string) => void;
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
 * Paths stay file-order indices. A double-click or F2 renames an item.
 */
export function ItemTree({ items, label, selection, onSelect, onRename }: Props) {
  const data = useMemo(() => treeNodes(items, ''), [items]);
  const path = selection?.path ?? null;
  const [expandedState, setExpandedState] = useState<Record<string, boolean>>({});
  const tree = useTree({
    selectedState: path === null ? [] : [path],
    expandedState,
    onExpandedStateChange: setExpandedState,
  });
  const root = useRef<HTMLUListElement>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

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
      treeItem(root.current, selection.path)
        ?.querySelector(':scope > div')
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
        if (!(event.target instanceof HTMLElement)) return;
        const value = event.target.dataset['value'];
        if (value === undefined) return;
        if (event.key === 'Enter') onSelect(value);
        else if (event.key === 'F2') setRenaming(value);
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
            onDoubleClick={() => {
              setRenaming(node.value);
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
              onDoubleClick={(event) => {
                if (hasChildren) event.stopPropagation();
              }}
            >
              {hasChildren ? (expanded ? '▾' : '▸') : ''}
            </Box>
            <ItemRow item={item}>
              {renaming === node.value && (
                <RenameField
                  name={itemName(item) ?? ''}
                  label={`Name of ${itemName(item) || itemType(item)}`}
                  emptyRefusal={null}
                  onAccept={(name) => {
                    onRename(node.value, name);
                  }}
                  onClose={(byKey) => {
                    setRenaming(null);
                    if (byKey) treeItem(root.current, node.value)?.focus();
                  }}
                />
              )}
            </ItemRow>
          </Group>
        );
      }}
    />
  );
}

function treeItem(tree: HTMLElement | null, path: string): HTMLElement | null {
  return tree?.querySelector<HTMLElement>(`[role="treeitem"][data-value="${path}"]`) ?? null;
}

/** The item's icon, name and formula mark; `children` stand in for the name while it is edited. */
function ItemRow({ item, children }: { item: Item; children: ReactNode }) {
  const type = itemType(item);
  return (
    <>
      <Box component="span" w={16} ta="center" c="dimmed" style={{ flexShrink: 0 }}>
        <span role="img" aria-label={type} title={type}>
          {ICONS[item.kind]}
        </span>
      </Box>
      {children || (
        <Text size="sm" truncate style={{ flex: 1 }}>
          {itemName(item) || '(unnamed)'}
          {item.kind === 'Opaque' && (
            <Text span size="xs" c="yellow">
              {' '}
              {type}
            </Text>
          )}
        </Text>
      )}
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
