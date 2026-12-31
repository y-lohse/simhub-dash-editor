import { ActionIcon, Group, Menu, Text, Tree } from '@mantine/core';
import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { widgetName } from '../model/edit-widgets';
import { AddButton } from './AddButton';
import { RenameField } from './RenameField';
import { RowName, rowKey, rowStyle } from './RowName';
import { TreeArrow, TreeIcon, treeRow, WIDGET_ICON } from './TreeRow';
import { OPEN_AFTER_MS } from './use-tree-drag';
import { useItemDrop } from './use-item-drop';
import { useRowRename } from './use-row-rename';

export interface FileActions {
  readonly onOpen: () => void;
  readonly onAddScreen: () => void;
  /** Null for the dashboard, whose file is not managed here. */
  readonly widget: {
    /** Why the widget cannot be called `name`; null when it can. */
    readonly nameProblem: (name: string) => string | null;
    readonly onRename: (name: string) => void;
    readonly onDuplicate: () => void;
    readonly onDelete: () => void;
  } | null;
}

interface Props extends FileActions {
  fileName: string;
  row: RefObject<HTMLLIElement | null>;
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  multiple: boolean;
  onItemDrop: (() => void) | null;
  settingsShown: boolean;
  children: ReactNode;
}

export function FileRow({
  fileName,
  row,
  expanded,
  setExpanded,
  multiple,
  onItemDrop,
  settingsShown,
  onOpen,
  onAddScreen,
  widget,
  children,
}: Props) {
  const label = widgetName(fileName);
  const type = widget === null ? 'Dashboard' : 'Widget';
  const [menu, setMenu] = useState(false);
  const rename = useRowRename(row);
  const drop = useItemDrop(onItemDrop);

  useEffect(() => {
    if (!drop.over || expanded || !multiple) return;
    const timer = window.setTimeout(() => {
      setExpanded(true);
    }, OPEN_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [drop.over, expanded, multiple, setExpanded]);
  // The menu does not give the focus back by itself.
  const staying = (run: () => void) => {
    row.current?.focus();
    run();
  };

  return (
    <li
      ref={row}
      role="treeitem"
      aria-level={1}
      aria-expanded={expanded}
      aria-current={settingsShown || undefined}
      aria-label={label}
      aria-description={type}
      tabIndex={widget === null ? 0 : -1}
      className={Tree.classes.node}
      onContextMenu={(event) => {
        if (event.target === event.currentTarget) {
          event.preventDefault();
          setMenu(true);
        }
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'ArrowRight') {
          if (expanded) row.current?.querySelector<HTMLElement>('[role="treeitem"]')?.focus();
          else setExpanded(true);
        } else if (event.key === 'ArrowLeft') setExpanded(false);
        else {
          rowKey(event, onOpen, widget === null ? null : rename.start);
          return;
        }
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <Group
        className={Tree.classes.label}
        {...treeRow}
        title={fileName}
        style={rowStyle(false, settingsShown, drop.dropping)}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest('button,[role="menu"]'))
            return;
          row.current?.focus();
          onOpen();
        }}
        onDoubleClick={(event) => {
          if (widget !== null && event.target instanceof Element && !event.target.closest('button'))
            rename.start();
        }}
        onDragOver={drop.onDragOver}
        onDragEnter={drop.onDragEnter}
        onDragLeave={drop.onDragLeave}
        onDrop={drop.onDrop}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenu(true);
        }}
      >
        <TreeArrow
          hasChildren
          expanded={expanded}
          onToggle={() => {
            row.current?.focus();
            setExpanded(!expanded);
          }}
        />
        <TreeIcon type={type} icon={widget === null ? '▤' : WIDGET_ICON} />
        {rename.renaming && widget !== null ? (
          <RenameField
            name={label}
            label={`Name of ${label}`}
            emptyRefusal="Enter a name."
            problem={widget.nameProblem}
            onAccept={widget.onRename}
            onClose={rename.onClose}
          />
        ) : (
          <RowName label={label} />
        )}
        <AddButton label={`Add a screen to ${label}`} onClick={onAddScreen} />
        {/* The name's field takes the focus, so the menu does not take it back. */}
        <Menu opened={menu} onChange={setMenu} position="bottom-end" returnFocus={false}>
          <Menu.Target>
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              aria-label={`Actions for ${label}`}
              title={`Actions for ${label}`}
            >
              ⋯
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown
            // A right-click on the menu itself is not one on the row.
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
          >
            {widget !== null && (
              <>
                <Menu.Item
                  rightSection={
                    <Text span size="xs" c="dimmed">
                      F2
                    </Text>
                  }
                  onClick={rename.start}
                >
                  Rename
                </Menu.Item>
                <Menu.Item
                  onClick={() => {
                    staying(widget.onDuplicate);
                  }}
                >
                  Duplicate
                </Menu.Item>
                <Menu.Item
                  onClick={() => {
                    staying(widget.onDelete);
                  }}
                >
                  Delete
                </Menu.Item>
                <Menu.Divider />
              </>
            )}
            <Menu.Item
              onClick={() => {
                staying(onAddScreen);
              }}
            >
              Add screen
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
      {expanded && children}
    </li>
  );
}
