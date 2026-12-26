import { Box, Group, Text } from '@mantine/core';
import { memo, type DragEvent, type MouseEvent } from 'react';
import type { Item } from '../model/dashboard';
import { LockButton } from './LockButton';
import { RenameField } from './RenameField';
import type { ItemRowData } from './item-rows';

/** What a row does. The same object for as long as the list is shown, acting on what is then. */
export interface RowActions {
  readonly click: (path: string, event: MouseEvent<HTMLElement>) => void;
  readonly rename: (path: string) => void;
  readonly contextMenu: (path: string) => void;
  readonly toggle: (path: string) => void;
  readonly dragStart: (path: string, event: DragEvent) => void;
  readonly dragEnd: () => void;
  readonly accept: (path: string, name: string) => void;
  readonly closeRename: (path: string, byKey: boolean) => void;
  readonly lock: (path: string, locked: boolean) => void;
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

// Each field of the row as a prop of its own: rows are rebuilt by any change of the list.
type Props = Omit<ItemRowData, 'key' | 'children'> & {
  /** The class the tree gives a row. */
  className: string | undefined;
  selected: boolean;
  expanded: boolean;
  hasChildren: boolean;
  /** Whether dragged items would be dropped into this one. */
  dropInto: boolean;
  renaming: boolean;
  actions: RowActions;
};

export const ItemListRow = memo(function ItemListRow({
  path,
  kind,
  type,
  name,
  formulas,
  locked,
  lockedBy,
  className,
  selected,
  expanded,
  hasChildren,
  dropInto,
  renaming,
  actions,
}: Props) {
  return (
    <Group
      className={className}
      data-selected={selected || undefined}
      data-value={path}
      data-item-row
      draggable={!renaming}
      onDragStart={(event) => {
        actions.dragStart(path, event);
      }}
      onDragEnd={actions.dragEnd}
      data-drop-into={dropInto || undefined}
      gap={6}
      wrap="nowrap"
      py={2}
      pr={6}
      bg={selected ? 'var(--mantine-primary-color-light)' : undefined}
      style={{
        cursor: 'pointer',
        borderRadius: 4,
        ...(dropInto && { boxShadow: 'inset 0 0 0 1px var(--mantine-primary-color-filled)' }),
      }}
      onMouseDown={(event) => {
        // The browser would select the text in between.
        if (event.shiftKey) event.preventDefault();
      }}
      onClick={(event) => {
        actions.click(path, event);
      }}
      onDoubleClick={(event) => {
        if (event.shiftKey || event.metaKey || event.ctrlKey) return;
        actions.rename(path);
      }}
      // Before the menu opens: it acts on the selection.
      onContextMenu={() => {
        actions.contextMenu(path);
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
          actions.toggle(path);
        }}
        onDoubleClick={(event) => {
          if (hasChildren) event.stopPropagation();
        }}
      >
        {hasChildren ? (expanded ? '▾' : '▸') : ''}
      </Box>
      <Box component="span" w={16} ta="center" c="dimmed" style={{ flexShrink: 0 }}>
        <span role="img" aria-label={type} title={type}>
          {ICONS[kind]}
        </span>
      </Box>
      {renaming ? (
        <RenameField
          name={name ?? ''}
          label={`Name of ${name || type}`}
          emptyRefusal={null}
          onAccept={(next) => {
            actions.accept(path, next);
          }}
          onClose={(byKey) => {
            actions.closeRename(path, byKey);
          }}
        />
      ) : (
        <Text size="sm" truncate style={{ flex: 1 }}>
          {name || '(unnamed)'}
          {kind === 'Opaque' && (
            <Text span size="xs" c="yellow">
              {' '}
              {type}
            </Text>
          )}
        </Text>
      )}
      {formulas && (
        <Text span size="sm" c="violet.4" fs="italic" role="img" aria-label="has formulas">
          ƒ
        </Text>
      )}
      <LockButton
        item={name || type}
        locked={locked}
        container={lockedBy}
        onChange={(next) => {
          actions.lock(path, next);
        }}
      />
    </Group>
  );
});
