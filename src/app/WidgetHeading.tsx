import { ActionIcon, Box, Menu, Text, UnstyledButton } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { widgetName } from '../model/edit-widgets';
import { RenameField } from './RenameField';

interface Props {
  fileName: string;
  onOpen: () => void;
  /** Why the widget cannot be called `name`; null when it can. */
  nameProblem: (name: string) => string | null;
  onRename: (name: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

/**
 * A widget file in the list, above its screens: a click opens it, a double-click or F2 renames it, and
 * its button or a right-click has the actions.
 */
export function WidgetHeading({
  fileName,
  onOpen,
  nameProblem,
  onRename,
  onDuplicate,
  onDelete,
}: Props) {
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const focusButton = useRef(false);
  // The button is back only once the field is gone.
  useEffect(() => {
    if (renaming || !focusButton.current) return;
    focusButton.current = false;
    button.current?.focus();
  }, [renaming]);

  if (renaming) {
    return (
      <RenameField
        name={widgetName(fileName)}
        label={`Name of ${fileName}`}
        emptyRefusal="Enter a name."
        problem={nameProblem}
        onAccept={onRename}
        onClose={(byKey) => {
          focusButton.current = byKey;
          setRenaming(false);
        }}
      />
    );
  }
  return (
    <Box
      style={{ display: 'flex', alignItems: 'center', flex: 1, minWidth: 0 }}
      onContextMenu={(event) => {
        event.preventDefault();
        setMenu(true);
      }}
    >
      <Text component="h3" size="xs" c="dimmed" my={0} truncate style={{ flex: 1 }}>
        <UnstyledButton
          ref={button}
          fz="inherit"
          c="inherit"
          title={`Open ${fileName}`}
          onClick={onOpen}
          onDoubleClick={() => {
            setRenaming(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'F2') setRenaming(true);
          }}
        >
          {fileName}
        </UnstyledButton>{' '}
        (widget)
      </Text>
      {/* The name's field takes the focus, so the menu does not take it back. */}
      <Menu opened={menu} onChange={setMenu} position="bottom-end" returnFocus={false}>
        <Menu.Target>
          <ActionIcon
            size="sm"
            variant="subtle"
            color="gray"
            aria-label={`Actions for ${fileName}`}
            title={`Actions for ${fileName}`}
          >
            ⋯
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item onClick={onOpen}>Open</Menu.Item>
          <Menu.Item
            rightSection={
              <Text span size="xs" c="dimmed">
                F2
              </Text>
            }
            onClick={() => {
              setRenaming(true);
            }}
          >
            Rename
          </Menu.Item>
          <Menu.Item onClick={onDuplicate}>Duplicate</Menu.Item>
          <Menu.Item onClick={onDelete}>Delete</Menu.Item>
        </Menu.Dropdown>
      </Menu>
    </Box>
  );
}
