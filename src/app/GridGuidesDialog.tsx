import { Button, Group, Modal, Radio, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import type { Size } from '../renderer/geometry';
import { MAX_GRID_COUNT, readGridAxis, type GridAxisRead, type GridTexts } from './grid-guides';
import { newGuide } from './guides';
import type { Grid, GridControl } from './use-guides';

const EMPTY: GridTexts = { count: '', gap: '', before: '', after: '' };
const NOTHING = 'Type a number of columns or rows.';

/** Beside the canvas, which shows the guides as they are typed. */
export function GridGuidesDialog({ grid, size }: { grid: GridControl; size: Size | null }) {
  return (
    <Modal
      opened={grid.opened && size !== null}
      onClose={grid.close}
      title="Guides from a grid"
      closeButtonProps={{ 'aria-label': 'Close' }}
      size={340}
      // At the edge: the default room would be taken from the canvas.
      xOffset={8}
      overlayProps={{ backgroundOpacity: 0 }}
      styles={{ inner: { justifyContent: 'flex-end' } }}
    >
      {/* Mounted with the dialog, so that it starts empty each time. */}
      {size !== null && <Form grid={grid} size={size} />}
    </Modal>
  );
}

/** The guides typed, or null while a value is wrong or there is no column or row. */
function toGrid(columns: GridAxisRead, rows: GridAxisRead, replace: boolean): Grid | null {
  if (columns.positions === null || rows.positions === null) return null;
  const guides = [
    ...columns.positions.map((at) => newGuide('x', at)),
    ...rows.positions.map((at) => newGuide('y', at)),
  ];
  return guides.length === 0 ? null : { guides, replace };
}

function Form({ grid, size }: { grid: GridControl; size: Size }) {
  const [typed, setTyped] = useState({ columns: EMPTY, rows: EMPTY, replace: true });
  // That nothing was asked for is said only once the user has tried to create.
  const [tried, setTried] = useState(false);
  const columns = readGridAxis(size.width, typed.columns);
  const rows = readGridAxis(size.height, typed.rows);
  const nothing = columns.positions?.length === 0 && rows.positions?.length === 0;

  const change = (next: typeof typed) => {
    setTyped(next);
    grid.preview(
      toGrid(
        readGridAxis(size.width, next.columns),
        readGridAxis(size.height, next.rows),
        next.replace,
      ),
    );
  };
  const field = (axis: 'columns' | 'rows', key: keyof GridTexts, label: string) => {
    const { problems } = axis === 'columns' ? columns : rows;
    const empty = tried && nothing && axis === 'columns' && key === 'count';
    return (
      <TextInput
        label={label}
        description={key === 'count' ? `0 to ${String(MAX_GRID_COUNT)}` : undefined}
        placeholder="0"
        inputMode="numeric"
        autoComplete="off"
        data-autofocus={axis === 'columns' && key === 'count' ? true : undefined}
        value={typed[axis][key]}
        error={problems[key] ?? (empty ? NOTHING : null)}
        onChange={(event) => {
          change({ ...typed, [axis]: { ...typed[axis], [key]: event.currentTarget.value } });
        }}
      />
    );
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        const made = toGrid(columns, rows, typed.replace);
        if (made !== null) grid.create(made);
      }}
    >
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          On this {size.width} × {size.height} screen, in pixels.
        </Text>
        <SimpleGrid cols={2} spacing="sm">
          {field('columns', 'count', 'Columns')}
          {field('rows', 'count', 'Rows')}
          {field('columns', 'gap', 'Column gap')}
          {field('rows', 'gap', 'Row gap')}
          {field('columns', 'before', 'Left margin')}
          {field('rows', 'before', 'Top margin')}
          {field('columns', 'after', 'Right margin')}
          {field('rows', 'after', 'Bottom margin')}
        </SimpleGrid>
        <Radio.Group
          label="Guides already on this screen"
          value={typed.replace ? 'replace' : 'add'}
          onChange={(value) => {
            change({ ...typed, replace: value === 'replace' });
          }}
        >
          <Group gap="md" mt={4}>
            <Radio value="replace" label="Replace them" />
            <Radio value="add" label="Keep and add" />
          </Group>
        </Radio.Group>
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={grid.close}>
            Cancel
          </Button>
          <Button type="submit">Create guides</Button>
        </Group>
        <Button variant="subtle" color="red" disabled={!grid.any} onClick={grid.removeAll}>
          Remove all guides of this screen
        </Button>
      </Stack>
    </form>
  );
}
