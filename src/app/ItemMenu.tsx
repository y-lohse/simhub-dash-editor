import { Menu, Text } from '@mantine/core';
import type { ReactElement } from 'react';

export interface ItemMenuEntry {
  readonly label: string;
  /** As the user's platform writes it. */
  readonly shortcut: string;
  readonly disabled: boolean;
  readonly run: () => void;
}

interface Props {
  entries: readonly ItemMenuEntry[];
  /** A line under the entries, on why some are disabled. */
  hint: string | null;
  opened: boolean;
  onOpenChange: (opened: boolean) => void;
  /** Whether the browser's own menu is left to show. */
  disabled: boolean;
  /** What a right-click opens the menu on. */
  children: ReactElement;
}

/** The right-click menu of the items, on the canvas and in the list, and of the screens. */
export function ItemMenu({ entries, hint, opened, onOpenChange, disabled, children }: Props) {
  return (
    <Menu
      opened={opened}
      onChange={onOpenChange}
      position="bottom-start"
      offset={2}
      width={220}
      shadow="md"
      transitionProps={{ duration: 0 }}
    >
      <Menu.ContextMenu disabled={disabled}>{children}</Menu.ContextMenu>
      {/* A right-click on the menu itself is not one on what is under it. */}
      <Menu.Dropdown
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        {entries.map(({ label, shortcut, disabled: unavailable, run }) => (
          <Menu.Item
            key={label}
            disabled={unavailable}
            rightSection={
              <Text span size="xs" c="dimmed">
                {shortcut}
              </Text>
            }
            onClick={run}
          >
            {label}
          </Menu.Item>
        ))}
        {hint !== null && (
          <Text size="xs" c="dimmed" px="sm" py={4}>
            {hint}
          </Text>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}
