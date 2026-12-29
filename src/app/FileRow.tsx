import { ActionIcon, Group, Menu, Text } from '@mantine/core';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { widgetName } from '../model/edit-widgets';
import { RenameField } from './RenameField';
import { RowName, rowStyle } from './RowName';
import type { screenMarks } from './screen-marks';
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

/** The screen a row stands for besides its file. */
export interface OnlyScreen {
  readonly isShown: boolean;
  readonly marks: ReturnType<typeof screenMarks>;
  readonly onItemDrop: (() => void) | null;
  readonly onDuplicate: () => void;
}

interface Props extends FileActions {
  fileName: string;
  /** The name, a button; it stays the same one as screens come and go. */
  button: RefObject<HTMLButtonElement | null>;
  /** The screen of a widget with one; null when the screens have rows of their own. */
  only: OnlyScreen | null;
  settingsShown: boolean;
}

/**
 * The dashboard or a widget in the list of screens: a click opens it with its settings, and its button
 * or a right-click has the actions. A double-click or F2 renames a widget.
 */
export function FileRow({
  fileName,
  button,
  only,
  settingsShown,
  onOpen,
  onAddScreen,
  widget,
}: Props) {
  const label = widgetName(fileName);
  const [menu, setMenu] = useState(false);
  const rename = useRowRename(button);
  const drop = useItemDrop(only?.onItemDrop ?? null);
  const row = useRef<HTMLDivElement>(null);
  const isShown = only?.isShown === true;
  useEffect(() => {
    if (isShown) row.current?.scrollIntoView({ block: 'nearest' });
  }, [isShown]);
  // The menu does not give the focus back by itself.
  const staying = (run: () => void) => () => {
    button.current?.focus();
    run();
  };

  return (
    <Group
      ref={row}
      wrap="nowrap"
      gap={4}
      mt={6}
      pl={6}
      style={rowStyle(isShown, settingsShown, drop.over)}
      onDragOver={drop.onDragOver}
      onDragLeave={drop.onDragLeave}
      onDrop={drop.onDrop}
      onContextMenu={(event) => {
        event.preventDefault();
        setMenu(true);
      }}
    >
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
        <RowName
          button={button}
          label={label}
          heading
          title={fileName}
          description={[
            widget === null ? 'Dashboard' : 'Widget',
            ...(only?.marks ? [only.marks.description] : []),
          ].join(', ')}
          marks={only?.marks ?? null}
          onCanvas={only === null ? null : isShown}
          settingsShown={settingsShown}
          onClick={onOpen}
          onRename={widget === null ? null : rename.start}
        />
      )}
      <ActionIcon
        size="sm"
        variant="subtle"
        color="gray"
        aria-label="Add screen"
        aria-description={label}
        title={`Add a screen to ${label}`}
        onClick={onAddScreen}
      >
        +
      </ActionIcon>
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
              <Menu.Item onClick={staying(onOpen)}>Open</Menu.Item>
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
              <Menu.Item onClick={staying(widget.onDuplicate)}>Duplicate</Menu.Item>
              <Menu.Item onClick={staying(widget.onDelete)}>Delete</Menu.Item>
              <Menu.Divider />
            </>
          )}
          <Menu.Item onClick={staying(onAddScreen)}>Add screen</Menu.Item>
          {only !== null && (
            <Menu.Item onClick={staying(only.onDuplicate)}>Duplicate screen</Menu.Item>
          )}
        </Menu.Dropdown>
      </Menu>
    </Group>
  );
}
