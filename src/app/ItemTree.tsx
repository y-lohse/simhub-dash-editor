import { Box, Text } from '@mantine/core';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Item } from '../model/dashboard';
import { ItemList, type ListActions } from './ItemList';
import { itemRows, sameRows, type ItemRowData } from './item-rows';
import { rangeTo, toggled, type ItemSelection } from './item-selection';
import { useTreeDrag } from './use-tree-drag';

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

const NONE: readonly string[] = [];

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
  const rows = useRows(items);
  const byPath = useMemo(() => new Map(allRows(rows).map((row) => [row.path, row])), [rows]);
  const paths = selection?.paths ?? NONE;
  // By item, not by place: adding and removing items moves the others' paths.
  const [expanded, setExpanded] = useState<ReadonlySet<ItemRowData['key']>>(new Set());
  const changeExpanded = useCallback((next: ReadonlySet<ItemRowData['key']>) => {
    // The tree reports its state also when it did not change.
    setExpanded((previous) =>
      previous.size === next.size && [...next].every((key) => previous.has(key)) ? previous : next,
    );
  }, []);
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
          new Set([
            ...previous,
            ...ancestors.flatMap((ancestor) => byPath.get(ancestor)?.key ?? []),
          ]),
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

  const open = useCallback(
    (path: string) => {
      const key = byPath.get(path)?.key;
      if (key !== undefined) setExpanded((previous) => new Set([...previous, key]));
    },
    [byPath],
  );
  const drag = useTreeDrag({
    items,
    selected: paths,
    dragged,
    onDrag,
    onMove,
    onOpen: open,
  });

  // A row that is not drawn again keeps what it was given: what the rows do reads the present items
  // and callbacks here. Set before the effect below, whose `focus()` reads them.
  const present = { byPath, paths, onSelect, onRename, onLock, drag };
  const latest = useRef(present);
  useLayoutEffect(() => {
    latest.current = present;
  });

  // Rows are keyed by place: focus goes along with a focused item that changes place.
  const focused = useRef<ItemRowData['key'] | null>(null);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (focused.current === null) return;
    if (active !== document.body && root.current?.contains(active) !== true) return;
    const path = [...byPath.values()].find((row) => row.key === focused.current)?.path;
    if (
      path === undefined ||
      active?.closest('[role="treeitem"]') === treeItem(root.current, path)
    ) {
      return;
    }
    treeItem(root.current, path)?.focus();
    // Only when items change place, not when the focus does.
  }, [byPath]);

  const [actions] = useState<ListActions>(() => ({
    click: (path, event) => {
      // As the tree's own handler does, which is a new one on every draw.
      event.stopPropagation();
      treeItem(root.current, path)?.focus();
      const { paths, onSelect } = latest.current;
      if (event.shiftKey) onSelect(rangeTo(paths, path));
      else if (event.metaKey || event.ctrlKey) onSelect(toggled(paths, path));
      else onSelect([path]);
    },
    rename: setRenaming,
    contextMenu: (path) => {
      const { paths, onSelect } = latest.current;
      if (!paths.includes(path)) onSelect([path]);
    },
    toggle: (path) => {
      const key = latest.current.byPath.get(path)?.key;
      if (key === undefined) return;
      setExpanded((previous) => {
        const next = new Set(previous);
        if (!next.delete(key)) next.add(key);
        return next;
      });
    },
    dragStart: (path, event) => {
      latest.current.drag.row.onDragStart(path, event);
    },
    dragEnd: () => {
      latest.current.drag.row.onDragEnd();
    },
    accept: (path, name) => {
      latest.current.onRename(path, name);
    },
    closeRename: (path, byKey) => {
      setRenaming(null);
      if (byKey) treeItem(root.current, path)?.focus();
    },
    lock: (path, locked) => {
      latest.current.onLock([path], locked);
    },
    focus: (event) => {
      const path = event.target.closest<HTMLElement>('[role="treeitem"]')?.dataset['value'];
      focused.current = path === undefined ? null : (latest.current.byPath.get(path)?.key ?? null);
    },
    blur: (event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) focused.current = null;
    },
    keyDown: (event) => {
      if (!(event.target instanceof HTMLElement)) return;
      const value = event.target.dataset['value'];
      if (value === undefined) return;
      if (event.key === 'Enter') latest.current.onSelect([value]);
      else if (event.key === 'F2') setRenaming(value);
    },
  }));

  if (items.length === 0) return <Text size="sm">This screen has no items.</Text>;
  return (
    <Box pos="relative" mih="100%" {...drag.list}>
      <ItemList
        ref={root}
        label={label}
        rows={rows}
        byPath={byPath}
        selected={paths}
        expanded={expanded}
        onExpandedChange={changeExpanded}
        renaming={renaming}
        dropInto={drag.mark?.target.container ?? null}
        actions={actions}
      />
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

/** The rows of `items`: the same array until an edit changes what one shows. */
function useRows(items: readonly Item[]): readonly ItemRowData[] {
  const next = useMemo(() => itemRows(items), [items]);
  const [kept, setKept] = useState(next);
  if (kept === next || sameRows(kept, next)) return kept;
  setKept(next);
  return next;
}

function allRows(rows: readonly ItemRowData[]): ItemRowData[] {
  return rows.flatMap((row) => [row, ...allRows(row.children)]);
}

function treeItem(tree: HTMLElement | null, path: string): HTMLElement | null {
  return tree?.querySelector<HTMLElement>(`[role="treeitem"][data-value="${path}"]`) ?? null;
}

function ancestorPaths(path: string): string[] {
  const segments = path.split('.');
  return segments.slice(1).map((_, i) => segments.slice(0, i + 1).join('.'));
}
