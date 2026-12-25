import { ActionIcon, Badge, Box, Group, Text, UnstyledButton } from '@mantine/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DashboardFile } from '../model/dashboard';
import { screenIdentity } from '../model/screen-identity';
import { ItemMenu, type ItemMenuEntry } from './ItemMenu';
import { RenameField } from './RenameField';
import { screenMarks } from './screen-marks';
import type { ScreenRef } from './shown-screen';
import { useScreenDrag, type DropLine } from './use-screen-drag';
import { ITEM_DRAG } from './use-tree-drag';

interface Props {
  file: DashboardFile;
  /** Names a widget file, with its actions; null for the main file. */
  heading: ReactNode;
  /** Whether roles and screen formulas have an effect in the file. */
  roles: boolean;
  /** The screen on the canvas. */
  shown: ScreenRef;
  /** The main file's screen the automatic choice picks; null for a widget file or none. */
  autoScreenIndex: number | null;
  onSelect: (screen: ScreenRef) => void;
  onRename: (screenIndex: number, name: string) => void;
  /** What takes the items being dragged for a screen; null when it takes none. */
  itemDrop: (screen: ScreenRef) => (() => void) | null;
  onAdd: () => void;
  onDuplicate: (screenIndex: number) => void;
  onDelete: (screenIndex: number) => void;
  onMove: (screenIndex: number, to: number) => void;
}

const LAST_SCREEN = 'The last screen of a file cannot be deleted.';

/**
 * A file's screens, each a button that shows it; a double-click or F2 renames it, dragging
 * reorders them and a right-click has the other actions.
 */
export function ScreenList({
  file,
  heading,
  roles,
  shown,
  autoScreenIndex,
  onSelect,
  onRename,
  itemDrop,
  onAdd,
  onDuplicate,
  onDelete,
  onMove,
}: Props) {
  const screens = file.dashboard.Screens ?? [];
  const drag = useScreenDrag(screens.length, onMove);
  const entry = (label: string, disabled: boolean, run: () => void): ItemMenuEntry => ({
    label,
    shortcut: '',
    disabled,
    run,
  });
  return (
    <>
      <Group wrap="nowrap" gap={4} mt={6}>
        {heading ?? (
          <Text component="h3" size="xs" c="dimmed" my={0} truncate style={{ flex: 1 }}>
            {file.fileName} (main)
          </Text>
        )}
        <ActionIcon
          size="sm"
          variant="subtle"
          color="gray"
          aria-label="Add screen"
          aria-description={file.fileName}
          title={`Add a screen to ${file.fileName}`}
          onClick={onAdd}
        >
          +
        </ActionIcon>
      </Group>
      {screens.length === 0 ? (
        <Text size="sm">No screens.</Text>
      ) : (
        <Box component="ul" m={0} p={0} aria-label={`Screens of ${file.fileName}`} {...drag.list}>
          {screens.map((screen, screenIndex) => (
            <ScreenRow
              key={screenIdentity(screen, screenIndex)}
              name={screen.Name ?? ''}
              label={screenLabel(screen.Name, screenIndex)}
              isShown={shown.fileName === file.fileName && shown.screenIndex === screenIndex}
              isAuto={autoScreenIndex === screenIndex}
              marks={screenMarks(screen, roles)}
              onSelect={() => {
                onSelect({ fileName: file.fileName, screenIndex });
              }}
              onRename={(name) => {
                onRename(screenIndex, name);
              }}
              onItemDrop={itemDrop({ fileName: file.fileName, screenIndex })}
              drag={drag.row(screenIndex)}
              dropLine={drag.lineOf(screenIndex)}
              entries={[
                entry('Duplicate', false, () => {
                  onDuplicate(screenIndex);
                }),
                entry('Delete', screens.length === 1, () => {
                  onDelete(screenIndex);
                }),
                entry('Move up', screenIndex === 0, () => {
                  onMove(screenIndex, screenIndex - 1);
                }),
                entry('Move down', screenIndex === screens.length - 1, () => {
                  onMove(screenIndex, screenIndex + 1);
                }),
              ]}
              hint={screens.length === 1 ? LAST_SCREEN : null}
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
  marks: ReturnType<typeof screenMarks>;
  onSelect: () => void;
  onRename: (name: string) => void;
  onItemDrop: (() => void) | null;
  drag: ReturnType<ReturnType<typeof useScreenDrag>['row']>;
  dropLine: DropLine;
  entries: readonly ItemMenuEntry[];
  hint: string | null;
}

function ScreenRow({
  name,
  label,
  isShown,
  isAuto,
  marks,
  onSelect,
  onRename,
  onItemDrop,
  drag,
  dropLine,
  entries,
  hint,
}: RowProps) {
  const [over, setOver] = useState(false);
  const [menu, setMenu] = useState(false);
  // Typed as `Group` types its ref; the element is the `li`.
  const row = useRef<HTMLDivElement>(null);
  // A screen just added or moved to may be out of view in a long list.
  useEffect(() => {
    if (isShown) row.current?.scrollIntoView({ block: 'nearest' });
  }, [isShown]);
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
    <ItemMenu entries={entries} hint={hint} opened={menu} onOpenChange={setMenu} disabled={false}>
      <Group
        ref={row}
        component="li"
        pos="relative"
        draggable={!renaming}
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
        onDragStart={drag.onDragStart}
        onDragEnd={drag.onDragEnd}
        onDragOver={(event) => {
          drag.onDragOver(event);
          if (onItemDrop === null || !event.dataTransfer.types.includes(ITEM_DRAG)) return;
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={(event) => {
          const to = event.relatedTarget;
          if (!(to instanceof Node && event.currentTarget.contains(to))) setOver(false);
        }}
        onDrop={(event) => {
          drag.onDrop(event);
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
          // The marks go under the name when the line has no room for both.
          <Group gap={6} style={{ flex: 1, minWidth: 0, rowGap: 0 }}>
            <UnstyledButton
              ref={button}
              fz="sm"
              py={2}
              aria-pressed={isShown}
              aria-description={marks?.description}
              style={{ flex: '1 1 4em', minWidth: 0, overflowWrap: 'anywhere' }}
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
            {marks !== null && (
              // The button's description says it to a screen reader.
              <Text
                size="xs"
                c="dimmed"
                lh={1.2}
                aria-hidden
                title={marks.description}
                onClick={onSelect}
              >
                {marks.text}
              </Text>
            )}
          </Group>
        )}
        {isAuto && (
          <Badge size="xs" variant="light" title="The screen Auto screen choice shows">
            Auto
          </Badge>
        )}
        {dropLine !== null && (
          <Box
            data-testid="screen-drop-line"
            data-edge={dropLine}
            pos="absolute"
            left={0}
            right={0}
            h={2}
            bg="var(--mantine-primary-color-filled)"
            style={{ [dropLine]: -1, pointerEvents: 'none' }}
          />
        )}
      </Group>
    </ItemMenu>
  );
}

export function screenLabel(name: string | undefined, index: number): string {
  return name === undefined || name === '' ? `Screen ${String(index + 1)}` : name;
}
