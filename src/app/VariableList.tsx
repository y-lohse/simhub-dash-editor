import { ActionIcon, Box, Group, Text, Title, UnstyledButton, VisuallyHidden } from '@mantine/core';
import { memo, useId, useState, type KeyboardEvent } from 'react';
import { ItemMenu, type ItemMenuEntry } from './ItemMenu';
import { useVariableDrag, type DropLine } from './use-variable-drag';

export interface VariableRow {
  readonly identity: string;
  readonly name: string;
  /** The current value as text; empty until it is computed. */
  readonly value: string;
  /** Why its formula fails; empty when it computes. */
  readonly problems: readonly string[];
}

interface Props {
  fileName: string;
  rows: readonly VariableRow[];
  /** The selected variable's identity. */
  selected: string | null;
  onAdd: () => void;
  onSelect: (identity: string) => void;
  onRename: (identity: string) => void;
  onDelete: (identity: string) => void;
  onMove: (identity: string, to: number) => void;
}

/**
 * A file's variables in the order they are computed, each with its current value. Dragging or
 * Alt + up and down reorders them, F2 renames, Delete deletes, and a right-click has these too.
 */
export const VariableList = memo(function VariableList({
  fileName,
  rows,
  selected,
  onAdd,
  onSelect,
  onRename,
  onDelete,
  onMove,
}: Props) {
  const drag = useVariableDrag(
    rows.map((row) => row.identity),
    onMove,
  );
  return (
    <Box component="section" aria-label="Dashboard variables" px="xs" pb="xs">
      <Group wrap="nowrap" gap={4} mt="xs">
        <Title order={2} fz="sm" style={{ flex: 1 }}>
          Dashboard variables
        </Title>
        <ActionIcon
          size="sm"
          variant="subtle"
          color="gray"
          aria-label="Add variable"
          title={`Add a variable to ${fileName}`}
          onClick={onAdd}
        >
          +
        </ActionIcon>
      </Group>
      <Text size="xs" c="dimmed" mb={4} style={{ overflowWrap: 'anywhere' }}>
        {fileName}, the file of the shown screen
      </Text>
      {rows.length === 0 ? (
        <Text size="sm">No variables.</Text>
      ) : (
        <Box
          component="ul"
          m={0}
          p={0}
          aria-label={`Variables of ${fileName}`}
          data-own-keys
          {...drag.list}
        >
          {rows.map((row, index) => (
            <Row
              key={row.identity}
              row={row}
              isSelected={row.identity === selected}
              index={index}
              count={rows.length}
              drag={drag.row(row.identity, index)}
              dropLine={drag.lineOf(index)}
              onSelect={onSelect}
              onRename={onRename}
              onDelete={onDelete}
              onMove={onMove}
            />
          ))}
        </Box>
      )}
    </Box>
  );
});

interface RowProps extends Pick<Props, 'onSelect' | 'onRename' | 'onDelete' | 'onMove'> {
  row: VariableRow;
  isSelected: boolean;
  index: number;
  count: number;
  drag: ReturnType<ReturnType<typeof useVariableDrag>['row']>;
  dropLine: DropLine;
}

function Row({
  row: { identity, name, value, problems },
  isSelected,
  index,
  count,
  drag,
  dropLine,
  onSelect,
  onRename,
  onDelete,
  onMove,
}: RowProps) {
  const [menu, setMenu] = useState(false);
  const problemId = useId();
  const reason = problems.length === 0 ? null : problems.join('\n');
  const entry = (
    label: string,
    shortcut: string,
    disabled: boolean,
    run: () => void,
  ): ItemMenuEntry => ({ label, shortcut, disabled, run });
  const up = () => {
    onMove(identity, index - 1);
  };
  const down = () => {
    onMove(identity, index + 1);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // A key the canvas's items took is not the row's.
    if (event.defaultPrevented) return;
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      if (event.key === 'ArrowUp') up();
      else down();
    } else if (event.key === 'F2') onRename(identity);
    else if (event.key === 'Delete') onDelete(identity);
    else return;
    event.preventDefault();
  };
  return (
    <ItemMenu
      entries={[
        entry('Rename', 'F2', false, () => {
          onRename(identity);
        }),
        entry('Delete', 'Del', false, () => {
          onDelete(identity);
        }),
        entry('Move up', 'Alt + ↑', index === 0, up),
        entry('Move down', 'Alt + ↓', index === count - 1, down),
      ]}
      hint={null}
      opened={menu}
      onOpenChange={setMenu}
    >
      <Box
        component="li"
        pos="relative"
        draggable
        bg={isSelected ? 'var(--mantine-primary-color-light)' : undefined}
        style={{ listStyle: 'none', borderRadius: 4 }}
        {...drag}
      >
        <UnstyledButton
          w="100%"
          px={6}
          py={2}
          aria-pressed={isSelected}
          aria-describedby={reason === null ? undefined : problemId}
          onClick={() => {
            onSelect(identity);
          }}
          onDoubleClick={() => {
            onRename(identity);
          }}
          onKeyDown={onKeyDown}
        >
          <Group wrap="nowrap" gap="xs" justify="space-between">
            <Text size="sm" display="flex" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
              {/* The mark takes the ƒ's place and width, so that the name has the same room. */}
              <Text
                span
                w="1em"
                ta="center"
                c={reason === null ? 'dimmed' : 'red'}
                fs={reason === null ? 'italic' : undefined}
                mr={6}
                style={{ flexShrink: 0 }}
                title={reason ?? undefined}
                data-testid={reason === null ? undefined : 'variable-problem'}
                aria-hidden
              >
                {reason === null ? 'ƒ' : '⚠\uFE0E'}
              </Text>
              <span style={{ minWidth: 0 }}>{name === '' ? '(unnamed)' : name}</span>
            </Text>
            <Text
              size="xs"
              c="dimmed"
              ff="monospace"
              truncate
              maw="50%"
              style={{ flexShrink: 0 }}
              title={value}
              data-testid="variable-value"
            >
              {value}
            </Text>
          </Group>
        </UnstyledButton>
        {reason !== null && <VisuallyHidden id={problemId}>Problem: {reason}</VisuallyHidden>}
        {dropLine !== null && (
          <Box
            data-testid="variable-drop-line"
            data-edge={dropLine}
            pos="absolute"
            left={0}
            right={0}
            h={2}
            bg="var(--mantine-primary-color-filled)"
            style={{ [dropLine]: -1, pointerEvents: 'none' }}
          />
        )}
      </Box>
    </ItemMenu>
  );
}
