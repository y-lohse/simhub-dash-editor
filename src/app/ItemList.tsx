import { Tree, useTree, type TreeNodeData } from '@mantine/core';
import { memo, useMemo, type FocusEvent, type KeyboardEvent, type RefObject } from 'react';
import { ItemListRow, type RowActions } from './ItemListRow';
import type { ItemRowData } from './item-rows';
import { INDENT } from './use-tree-drag';

/** What the list and its rows do; the same object for as long as the list is shown. */
export interface ListActions extends RowActions {
  readonly focus: (event: FocusEvent<HTMLElement>) => void;
  readonly blur: (event: FocusEvent<HTMLElement>) => void;
  readonly keyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

interface Props {
  ref: RefObject<HTMLUListElement | null>;
  label: string;
  /** In file order. */
  rows: readonly ItemRowData[];
  /** The rows of every depth by their paths. */
  byPath: ReadonlyMap<string, ItemRowData>;
  selected: readonly string[];
  /** The keys of the open containers. */
  expanded: ReadonlySet<ItemRowData['key']>;
  onExpandedChange: (expanded: ReadonlySet<ItemRowData['key']>) => void;
  /** The path of the item being renamed, or null. */
  renaming: string | null;
  /** The path of the container dragged items would be dropped into, or null. */
  dropInto: string | null;
  actions: ListActions;
}

/** The tree of the item list. Memoised: most edits change nothing it shows. */
export const ItemList = memo(function ItemList({
  ref,
  label,
  rows,
  byPath,
  selected,
  expanded,
  onExpandedChange,
  renaming,
  dropInto,
  actions,
}: Props) {
  const data = useMemo(() => treeNodes(rows), [rows]);
  const tree = useTree({
    multiple: true,
    selectedState: [...selected],
    expandedState: Object.fromEntries(
      [...byPath.values()].map(({ path, key }) => [path, expanded.has(key)]),
    ),
    onExpandedStateChange: (next) => {
      onExpandedChange(
        new Set(
          [...byPath.values()].flatMap(({ path, key }) => (next[path] === true ? [key] : [])),
        ),
      );
    },
  });
  return (
    <Tree
      ref={ref}
      aria-label={label}
      data={data}
      tree={tree}
      expandOnClick={false}
      levelOffset={INDENT}
      onFocus={actions.focus}
      onBlur={actions.blur}
      onKeyDown={actions.keyDown}
      renderNode={({ node, expanded: open, hasChildren, selected: chosen, elementProps }) => {
        const row = byPath.get(node.value);
        if (row === undefined) return null;
        return (
          <ItemListRow
            path={row.path}
            kind={row.kind}
            type={row.type}
            name={row.name}
            formulas={row.formulas}
            locked={row.locked}
            lockedBy={row.lockedBy}
            className={elementProps.className}
            selected={chosen}
            expanded={open}
            hasChildren={hasChildren}
            dropInto={dropInto === row.path}
            renaming={renaming === row.path}
            actions={actions}
          />
        );
      }}
    />
  );
});

/** Front to back, the reverse of file order. */
function treeNodes(rows: readonly ItemRowData[]): TreeNodeData[] {
  return rows
    .map(({ path, name, children }) => ({
      value: path,
      label: name,
      ...(children.length > 0 && { children: treeNodes(children) }),
    }))
    .reverse();
}
