import { Box, Group, Text, Tree } from '@mantine/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DashboardFile } from '../model/dashboard';
import { widgetName } from '../model/edit-widgets';
import { screenIdentity } from '../model/screen-identity';
import { SectionHeader } from './SectionHeader';
import { FileRow, type FileActions } from './FileRow';
import { ItemMenu, type ItemMenuEntry } from './ItemMenu';
import { RenameField } from './RenameField';
import { RowName, rowKey, rowStyle } from './RowName';
import { screenMarks } from './screen-marks';
import type { SettingsTarget } from './settings-target';
import type { ScreenRef } from './shown-screen';
import { treeNameOffset, treeRow } from './TreeRow';
import { INDENT } from './use-tree-drag';
import { useItemDrop } from './use-item-drop';
import { useRowRename } from './use-row-rename';
import { useScreenDrag, type DropLine } from './use-screen-drag';

interface Props {
  file: DashboardFile;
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

export function ScreenTree({ children, onAdd }: { children: ReactNode; onAdd: () => void }) {
  return (
    <Box
      component="nav"
      aria-label="Screens"
      px="xs"
      pb="xs"
      mah="35%"
      style={{
        flexShrink: 0,
        overflow: 'auto',
        borderBottom: '1px solid var(--mantine-color-default-border)',
      }}
    >
      <SectionHeader title="Screens" addLabel="Add a widget" onAdd={onAdd} />
      <ul
        role="tree"
        aria-label="Screens"
        data-ignores-delete
        className={Tree.classes.root}
        onKeyDown={(event) => {
          const row = event.target;
          if (!(row instanceof HTMLElement) || row.role !== 'treeitem') return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const rows = [
              ...event.currentTarget.querySelectorAll<HTMLElement>('[role="treeitem"]'),
            ];
            rows[rows.indexOf(row) + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
          } else if (event.key === 'ArrowLeft') {
            row.parentElement?.closest<HTMLElement>('[role="treeitem"]')?.focus();
          } else if (event.key !== 'ArrowRight') return;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        {children}
      </ul>
    </Box>
  );
}

export function ScreenList({
  file,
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
  const fileRow = useRef<HTMLLIElement>(null);
  const ownSettings = settings?.file === file ? settings : null;
  const isShown = (screenIndex: number) =>
    shown.fileName === fileName && shown.screenIndex === screenIndex;
  const entry = (label: string, disabled: boolean, run: () => void): ItemMenuEntry => ({
    label,
    shortcut: '',
    disabled,
    run,
  });
  const widget = fileActions.widget !== null;
  const shownScreen = shown.fileName === fileName ? screens[shown.screenIndex] : undefined;
  const identity =
    shownScreen === undefined ? null : screenIdentity(shownScreen, shown.screenIndex);
  const [previous, setPrevious] = useState(identity);
  const [expanded, setExpanded] = useState(!widget || identity !== null);
  if (previous !== identity) {
    setPrevious(identity);
    if (identity !== null) setExpanded(true);
  }
  return (
    <FileRow
      {...fileActions}
      fileName={fileName}
      row={fileRow}
      expanded={expanded}
      setExpanded={setExpanded}
      onItemDrop={widget && screens.length === 1 ? itemDrop({ fileName, screenIndex: 0 }) : null}
      multiple={screens.length > 1}
      settingsShown={ownSettings?.showsFile === true}
    >
      {screens.length === 0 && (
        <Text size="sm" pl={18}>
          No screens.
        </Text>
      )}
      {screens.length > 0 && (
        <Box
          component="ul"
          m={0}
          p={0}
          role="group"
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
                    fileRow.current?.focus();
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
    </FileRow>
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
  const row = useRef<HTMLLIElement>(null);
  // A screen just added or moved to may be out of view in a long list.
  useEffect(() => {
    if (isShown) row.current?.scrollIntoView({ block: 'nearest' });
  }, [isShown]);
  const rename = useRowRename(row);

  return (
    <ItemMenu entries={entries} hint={hint} opened={menu} onOpenChange={setMenu}>
      <li
        ref={row}
        role="treeitem"
        aria-level={2}
        className={Tree.classes.node}
        aria-label={label}
        aria-description={marks?.description}
        aria-current={settingsShown || undefined}
        aria-selected={isShown}
        tabIndex={-1}
        onKeyDown={(event) => {
          rowKey(event, onSelect, rename.start);
        }}
      >
        <Group
          className={Tree.classes.label}
          onClick={() => {
            row.current?.focus();
            onSelect();
          }}
          onDoubleClick={rename.start}
          pos="relative"
          draggable={!rename.renaming}
          {...treeRow}
          pl={INDENT + treeNameOffset}
          mih="calc(1lh + 4px * var(--mantine-scale))"
          style={rowStyle(isShown, settingsShown, drop.dropping)}
          onDragStart={drag.onDragStart}
          onDragEnd={drag.onDragEnd}
          onDragOver={(event) => {
            drag.onDragOver(event);
            drop.onDragOver(event);
          }}
          onDragEnter={drop.onDragEnter}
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
            <RowName label={label} />
          )}
          {marks !== null && (
            <Text
              component="span"
              size="xs"
              c="dimmed"
              truncate
              maw="60%"
              aria-hidden
              title={marks.description}
            >
              {marks.text}
            </Text>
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
      </li>
    </ItemMenu>
  );
}

export function screenLabel(name: string | undefined, index: number): string {
  return name === undefined || name === '' ? `Screen ${String(index + 1)}` : name;
}
