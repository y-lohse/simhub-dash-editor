import { Box, Group, Text, Tree, useTree, type TreeNodeData } from '@mantine/core';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { itemsWithPaths, SCREEN } from '../model/containers';
import { ITEM_ID, type Item, type ItemId } from '../model/dashboard';
import { hasOwnLock } from '../model/item-lock';
import { itemBindings } from './item-bindings';
import { childItems, itemName, itemType } from './item-summary';
import { rangeTo, toggled, type ItemSelection } from './item-selection';
import { LockButton } from './LockButton';
import { itemAtPath } from './problem-item';
import { RenameField } from './RenameField';
import { INDENT, useTreeDrag } from './use-tree-drag';

interface Props {
  items: Item[];
  label: string;
  selection: ItemSelection | null;
  onSelect: (paths: readonly string[]) => void;
  onRename: (path: string, name: string) => void;
  onLock: (paths: readonly string[], locked: boolean) => void;
  /** The paths of the items being dragged, null without a drag. */
  dragged: readonly string[] | null;
  onDrag: (paths: readonly string[] | null) => void;
  /** Items dropped at a place of this screen, `index` as `ItemPlace` counts it. */
  onMove: (paths: readonly string[], container: string, index: number) => void;
}

const ICONS: Record<Item['kind'], string> = {
  TextItem: 'T',
  RectangleItem: '▭',
  EllipseItem: '◯',
  ImageItem: '▧',
  Layer: '❏',
  GroupItem: '▣',
  ButtonItem: '◉',
  GradientItem: '◧',
  LinearGaugeItem: '▰',
  ArcGaugeItem: '◔',
  WidgetItem: '❖',
  Opaque: '?',
};

/**
 * The items front to back, the reverse of file order, with containers collapsed until opened.
 * Paths stay file-order indices. Shift + click selects a range, Cmd/Ctrl + click adds or removes an
 * item. A double-click or F2 renames one, the padlock locks it, and dragging moves the selected
 * items.
 */
export function ItemTree({
  items,
  label,
  selection,
  onSelect,
  onRename,
  onLock,
  dragged,
  onDrag,
  onMove,
}: Props) {
  const data = useMemo(() => treeNodes(items, ''), [items]);
  const paths = selection?.paths ?? [];
  // By item, not by place: adding and removing items moves the others' paths.
  const [expanded, setExpanded] = useState<ReadonlySet<ItemId | string>>(new Set());
  const keys = useMemo(
    () =>
      new Map(itemsWithPaths(items, SCREEN).map(({ item, path }) => [path, item[ITEM_ID] ?? path])),
    [items],
  );
  const expandedState = Object.fromEntries(
    [...keys].map(([path, key]) => [path, expanded.has(key)]),
  );
  const tree = useTree({
    multiple: true,
    selectedState: [...paths],
    expandedState,
    onExpandedStateChange: (next) => {
      setExpanded(new Set([...keys].flatMap(([path, key]) => (next[path] === true ? [key] : []))));
    },
  });
  const root = useRef<HTMLUListElement>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  // Opens the containers of a new selection, while rendering rather than in an effect.
  const [revealed, setRevealed] = useState<ItemSelection | null>(null);
  if (selection !== revealed) {
    setRevealed(selection);
    if (selection !== null) {
      const ancestors = selection.paths.flatMap(ancestorPaths);
      setExpanded(
        (previous) =>
          new Set([...previous, ...ancestors.flatMap((ancestor) => keys.get(ancestor) ?? [])]),
      );
    }
  }

  useEffect(() => {
    const chosen = selection?.paths.at(-1);
    if (chosen === undefined) return;
    const frame = requestAnimationFrame(() => {
      treeItem(root.current, chosen)
        ?.querySelector(':scope > div')
        ?.scrollIntoView({ block: 'nearest' });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [selection]);

  // Rows are keyed by place: focus goes along with a focused item that changes place.
  const focused = useRef<ItemId | string | null>(null);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (focused.current === null) return;
    if (active !== document.body && root.current?.contains(active) !== true) return;
    const path = [...keys].find(([, key]) => key === focused.current)?.[0];
    if (
      path === undefined ||
      active?.closest('[role="treeitem"]') === treeItem(root.current, path)
    ) {
      return;
    }
    treeItem(root.current, path)?.focus();
    // Only when items change place, not when the focus does.
  }, [keys]);

  const open = useCallback(
    (path: string) => {
      const key = keys.get(path);
      if (key !== undefined) setExpanded((previous) => new Set([...previous, key]));
    },
    [keys],
  );
  const drag = useTreeDrag({
    items,
    selected: paths,
    dragged,
    onDrag,
    onMove,
    onOpen: open,
  });

  if (items.length === 0) return <Text size="sm">This screen has no items.</Text>;
  const list = (
    <Tree
      ref={root}
      aria-label={label}
      data={data}
      tree={tree}
      expandOnClick={false}
      levelOffset={INDENT}
      onFocus={(event) => {
        const path = event.target.closest<HTMLElement>('[role="treeitem"]')?.dataset['value'];
        focused.current = path === undefined ? null : (keys.get(path) ?? null);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) focused.current = null;
      }}
      onKeyDown={(event) => {
        if (!(event.target instanceof HTMLElement)) return;
        const value = event.target.dataset['value'];
        if (value === undefined) return;
        if (event.key === 'Enter') onSelect([value]);
        else if (event.key === 'F2') setRenaming(value);
      }}
      renderNode={({ node, expanded, hasChildren, selected, elementProps }) => {
        const item = itemAtPath(items, node.value);
        if (item === undefined) return null;
        const container = ancestorPaths(node.value)
          .map((path) => itemAtPath(items, path))
          .find((ancestor) => ancestor !== undefined && hasOwnLock(ancestor));
        return (
          <Group
            {...elementProps}
            data-item-row
            draggable={renaming !== node.value}
            onDragStart={(event) => {
              drag.row.onDragStart(node.value, event);
            }}
            onDragEnd={drag.row.onDragEnd}
            data-drop-into={drag.mark?.target.container === node.value || undefined}
            gap={6}
            wrap="nowrap"
            py={2}
            pr={6}
            bg={selected ? 'var(--mantine-primary-color-light)' : undefined}
            style={{
              ...elementProps.style,
              cursor: 'pointer',
              borderRadius: 4,
              ...(drag.mark?.target.container === node.value && {
                boxShadow: 'inset 0 0 0 1px var(--mantine-primary-color-filled)',
              }),
            }}
            onMouseDown={(event) => {
              // The browser would select the text in between.
              if (event.shiftKey) event.preventDefault();
            }}
            onClick={(event) => {
              elementProps.onClick(event);
              if (event.shiftKey) onSelect(rangeTo(paths, node.value));
              else if (event.metaKey || event.ctrlKey) onSelect(toggled(paths, node.value));
              else onSelect([node.value]);
            }}
            onDoubleClick={(event) => {
              if (event.shiftKey || event.metaKey || event.ctrlKey) return;
              setRenaming(node.value);
            }}
            // Before the menu opens: it acts on the selection.
            onContextMenu={() => {
              if (!paths.includes(node.value)) onSelect([node.value]);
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
            <LockButton
              item={itemName(item) || itemType(item)}
              locked={hasOwnLock(item)}
              container={
                container === undefined ? null : itemName(container) || itemType(container)
              }
              onChange={(locked) => {
                onLock([node.value], locked);
              }}
            />
          </Group>
        );
      }}
    />
  );
  return (
    <Box pos="relative" mih="100%" {...drag.list}>
      {list}
      {drag.mark !== null && (
        <Box
          data-testid="drop-line"
          data-container={drag.mark.target.container}
          data-index={drag.mark.target.index}
          pos="absolute"
          top={drag.mark.top - 1}
          left={drag.mark.left}
          right={0}
          h={2}
          bg="var(--mantine-primary-color-filled)"
          style={{ pointerEvents: 'none' }}
        />
      )}
    </Box>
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
