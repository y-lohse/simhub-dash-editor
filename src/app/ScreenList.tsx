import { Badge, Box, Group, Text, UnstyledButton } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import type { DashboardFile } from '../model/dashboard';
import { RenameField } from './RenameField';
import type { ScreenRef } from './shown-screen';
import { ITEM_DRAG } from './use-tree-drag';

interface Props {
  file: DashboardFile;
  isMain: boolean;
  /** The screen on the canvas. */
  shown: ScreenRef;
  /** The main file's screen the automatic choice picks; null for a widget file or none. */
  autoScreenIndex: number | null;
  onSelect: (screen: ScreenRef) => void;
  onRename: (screenIndex: number, name: string) => void;
  /** What takes the items being dragged for a screen; null when it takes none. */
  itemDrop: (screen: ScreenRef) => (() => void) | null;
}

/** A file's screens, each a button that shows it; a double-click or F2 renames it. */
export function ScreenList({
  file,
  isMain,
  shown,
  autoScreenIndex,
  onSelect,
  onRename,
  itemDrop,
}: Props) {
  const screens = file.dashboard.Screens ?? [];
  return (
    <>
      <Text component="h3" size="xs" c="dimmed" mt={6} mb={0} truncate>
        {file.fileName} {isMain ? '(main)' : '(widget)'}
      </Text>
      {screens.length === 0 ? (
        <Text size="sm">No screens.</Text>
      ) : (
        <Box component="ul" m={0} p={0} aria-label={`Screens of ${file.fileName}`}>
          {screens.map((screen, screenIndex) => (
            <ScreenRow
              key={screenIndex}
              name={screen.Name ?? ''}
              label={screenLabel(screen.Name, screenIndex)}
              isShown={shown.fileName === file.fileName && shown.screenIndex === screenIndex}
              isAuto={autoScreenIndex === screenIndex}
              onSelect={() => {
                onSelect({ fileName: file.fileName, screenIndex });
              }}
              onRename={(name) => {
                onRename(screenIndex, name);
              }}
              onItemDrop={itemDrop({ fileName: file.fileName, screenIndex })}
            />
          ))}
        </Box>
      )}
    </>
  );
}

interface RowProps {
  name: string;
  label: string;
  isShown: boolean;
  isAuto: boolean;
  onSelect: () => void;
  onRename: (name: string) => void;
  onItemDrop: (() => void) | null;
}

function ScreenRow({ name, label, isShown, isAuto, onSelect, onRename, onItemDrop }: RowProps) {
  const [over, setOver] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const focusButton = useRef(false);
  // The button is back only once the field is gone.
  useEffect(() => {
    if (renaming || !focusButton.current) return;
    focusButton.current = false;
    button.current?.focus();
  }, [renaming]);

  return (
    <Group
      component="li"
      wrap="nowrap"
      gap="xs"
      px={6}
      bg={isShown ? 'var(--mantine-primary-color-light)' : undefined}
      style={{
        listStyle: 'none',
        borderRadius: 4,
        ...(over &&
          onItemDrop !== null && {
            boxShadow: 'inset 0 0 0 1px var(--mantine-primary-color-filled)',
          }),
      }}
      onDragOver={(event) => {
        if (onItemDrop === null || !event.dataTransfer.types.includes(ITEM_DRAG)) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        const to = event.relatedTarget;
        if (!(to instanceof Node && event.currentTarget.contains(to))) setOver(false);
      }}
      onDrop={(event) => {
        setOver(false);
        if (onItemDrop === null || !event.dataTransfer.types.includes(ITEM_DRAG)) return;
        event.preventDefault();
        onItemDrop();
      }}
    >
      {renaming ? (
        <RenameField
          name={name}
          label={`Name of ${label}`}
          emptyRefusal="A screen needs a name."
          onAccept={onRename}
          onClose={(byKey) => {
            focusButton.current = byKey;
            setRenaming(false);
          }}
        />
      ) : (
        <UnstyledButton
          ref={button}
          fz="sm"
          py={2}
          aria-pressed={isShown}
          style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}
          onClick={onSelect}
          onDoubleClick={() => {
            setRenaming(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'F2') setRenaming(true);
          }}
        >
          {label}
        </UnstyledButton>
      )}
      {isAuto && (
        <Badge size="xs" variant="light" title="The screen Auto screen choice shows">
          Auto
        </Badge>
      )}
    </Group>
  );
}

export function screenLabel(name: string | undefined, index: number): string {
  return name === undefined || name === '' ? `Screen ${String(index + 1)}` : name;
}
