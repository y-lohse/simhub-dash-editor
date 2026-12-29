import { Box, Group, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import type { DashboardFile } from '../model/dashboard';
import { widgetName } from '../model/edit-widgets';
import { screenIdentity } from '../model/screen-identity';
import { FileRow, type FileActions } from './FileRow';
import { ItemMenu, type ItemMenuEntry } from './ItemMenu';
import { RenameField } from './RenameField';
import { RowName, rowStyle } from './RowName';
import { screenMarks } from './screen-marks';
import type { SettingsTarget } from './settings-target';
import type { ScreenRef } from './shown-screen';
import { useItemDrop } from './use-item-drop';
import { useRowRename } from './use-row-rename';
import { useScreenDrag, type DropLine } from './use-screen-drag';

interface Props {
  file: DashboardFile;
  /** Whether the file's row stands for its one screen too. */
  oneRow: boolean;
  fileActions: FileActions;
  /** Whether roles and screen formulas have an effect in the file. */
  roles: boolean;
  /** The screen on the canvas. */
  shown: ScreenRef;
  /** Whose settings Properties shows; null while it shows those of something else. */
  settings: SettingsTarget | null;
  onSelect: (screen: ScreenRef) => void;
  onRename: (screenIndex: number, name: string) => void;
  /** What takes the items being dragged for a screen; null when it takes none. */
  itemDrop: (screen: ScreenRef) => (() => void) | null;
  onDuplicate: (screenIndex: number) => void;
  onDelete: (screenIndex: number) => void;
  onMove: (screenIndex: number, to: number) => void;
}

const LAST_SCREEN = 'The last screen of a file cannot be deleted.';

/**
 * A file's row and, indented under it, its screens, each a button that shows it; a double-click or F2
 * renames it, dragging reorders them and a right-click has the other actions.
 */
export function ScreenList({
  file,
  oneRow,
  fileActions,
  roles,
  shown,
  settings,
  onSelect,
  onRename,
  itemDrop,
  onDuplicate,
  onDelete,
  onMove,
}: Props) {
  const { fileName } = file;
  const screens = file.dashboard.Screens ?? [];
  const drag = useScreenDrag(screens.length, onMove);
  const fileButton = useRef<HTMLButtonElement>(null);
  const ownSettings = settings?.file === file ? settings : null;
  const isShown = (screenIndex: number) =>
    shown.fileName === fileName && shown.screenIndex === screenIndex;
  const entry = (label: string, disabled: boolean, run: () => void): ItemMenuEntry => ({
    label,
    shortcut: '',
    disabled,
    run,
  });
  const only = oneRow ? screens[0] : undefined;
  return (
    <>
      <FileRow
        {...fileActions}
        fileName={fileName}
        button={fileButton}
        only={
          only === undefined
            ? null
            : {
                isShown: isShown(0),
                marks: screenMarks(only, roles),
                onItemDrop: itemDrop({ fileName, screenIndex: 0 }),
                onDuplicate: () => {
                  onDuplicate(0);
                },
              }
        }
        settingsShown={ownSettings?.showsFile === true}
      />
      {screens.length === 0 && (
        <Text size="sm" pl={18}>
          No screens.
        </Text>
      )}
      {screens.length > 0 && only === undefined && (
        <Box
          component="ul"
          m={0}
          p={0}
          pl={12}
          aria-label={`Screens of ${widgetName(fileName)}`}
          {...drag.list}
        >
          {screens.map((screen, screenIndex) => (
            <ScreenRow
              key={screenIdentity(screen, screenIndex)}
              name={screen.Name ?? ''}
              label={screenLabel(screen.Name, screenIndex)}
              isShown={isShown(screenIndex)}
              settingsShown={
                ownSettings?.showsFile === false && ownSettings.screenIndex === screenIndex
              }
              marks={screenMarks(screen, roles)}
              onSelect={() => {
                onSelect({ fileName, screenIndex });
              }}
              onRename={(name) => {
                onRename(screenIndex, name);
              }}
              onItemDrop={itemDrop({ fileName, screenIndex })}
              drag={drag.row(screenIndex)}
              dropLine={drag.lineOf(screenIndex)}
              entries={[
                entry('Duplicate', false, () => {
                  onDuplicate(screenIndex);
                }),
                {
                  label: 'Delete',
                  shortcut: '',
                  disabled: screens.length === 1,
                  run: () => {
                    // The screen's own row, which had the focus, goes.
                    fileButton.current?.focus();
                    onDelete(screenIndex);
                  },
                },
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
  settingsShown: boolean;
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
  settingsShown,
  marks,
  onSelect,
  onRename,
  onItemDrop,
  drag,
  dropLine,
  entries,
  hint,
}: RowProps) {
  const drop = useItemDrop(onItemDrop);
  const [menu, setMenu] = useState(false);
  // Typed as `Group` types its ref; the element is the `li`.
  const row = useRef<HTMLDivElement>(null);
  // A screen just added or moved to may be out of view in a long list.
  useEffect(() => {
    if (isShown) row.current?.scrollIntoView({ block: 'nearest' });
  }, [isShown]);
  const button = useRef<HTMLButtonElement>(null);
  const rename = useRowRename(button);

  return (
    <ItemMenu entries={entries} hint={hint} opened={menu} onOpenChange={setMenu} disabled={false}>
      <Group
        ref={row}
        component="li"
        pos="relative"
        draggable={!rename.renaming}
        wrap="nowrap"
        gap="xs"
        px={6}
        style={{ listStyle: 'none', ...rowStyle(isShown, settingsShown, drop.over) }}
        onDragStart={drag.onDragStart}
        onDragEnd={drag.onDragEnd}
        onDragOver={(event) => {
          drag.onDragOver(event);
          drop.onDragOver(event);
        }}
        onDragLeave={drop.onDragLeave}
        onDrop={(event) => {
          drag.onDrop(event);
          drop.onDrop(event);
        }}
      >
        {rename.renaming ? (
          <RenameField
            name={name}
            label={`Name of ${label}`}
            emptyRefusal="A screen needs a name."
            onAccept={onRename}
            onClose={rename.onClose}
          />
        ) : (
          <RowName
            button={button}
            label={label}
            heading={false}
            title={null}
            description={marks?.description}
            marks={marks}
            onCanvas={isShown}
            settingsShown={settingsShown}
            onClick={onSelect}
            onRename={rename.start}
          />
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
