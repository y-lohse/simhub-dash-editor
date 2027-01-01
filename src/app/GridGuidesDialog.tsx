import {
  Button,
  Divider,
  Group,
  Modal,
  Radio,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useId, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Size } from '../renderer/geometry';
import { readGridAxis, stepGridText, type GridAxisRead, type GridTexts } from './grid-guides';
import { newGuide } from './guides';
import { keySteps } from './key-steps';
import { PANEL_BORDER } from './SidePanel';
import type { Grid, GridControl } from './use-guides';
import { usePanelPlace } from './use-panel-place';

const EMPTY: GridTexts = { count: '', gap: '', before: '', after: '' };
const NOTHING = 'Type a number of columns or rows.';

interface Props {
  grid: GridControl;
  size: Size | null;
  /** The right panel, which the dialog covers. */
  panel: HTMLElement | null;
}

/** Over the right panel, beside the canvas, which shows the guides as they are typed. */
export function GridGuidesDialog({ grid, size, panel }: Props) {
  const opened = grid.opened && size !== null;
  const place = usePanelPlace(panel, opened);
  return (
    <Modal
      opened={opened && place !== null}
      onClose={grid.close}
      title="Guides from a grid"
      closeButtonProps={{ 'aria-label': 'Close' }}
      radius={0}
      // The default one moves the dialog, which would show the panel around it.
      transitionProps={{ transition: 'fade' }}
      overlayProps={{ backgroundOpacity: 0 }}
      styles={{
        inner: { ...place, right: 'auto', bottom: 'auto', padding: 0 },
        content: {
          flex: 1,
          height: '100%',
          maxHeight: '100%',
          borderLeft: PANEL_BORDER,
          boxShadow: 'none',
        },
      }}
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
  const marginsTitle = useId();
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
    const write = (text: string) => {
      change({ ...typed, [axis]: { ...typed[axis], [key]: text } });
    };
    return (
      <TextInput
        label={label}
        placeholder="0"
        inputMode="numeric"
        autoComplete="off"
        data-autofocus={axis === 'columns' && key === 'count' ? true : undefined}
        value={typed[axis][key]}
        error={problems[key] ?? (empty ? NOTHING : null)}
        onChange={(event) => {
          write(event.currentTarget.value);
        }}
        onKeyDown={(event) => {
          const steps = event.nativeEvent.isComposing ? null : keySteps(event);
          if (steps === null) return;
          // The caret stays where it is.
          event.preventDefault();
          const next = stepGridText(key, typed[axis][key], steps);
          if (next === null) return;
          // Drawn before the next press is handled, which would else step from the old value.
          flushSync(() => {
            write(next);
          });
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
        <SimpleGrid cols={2} spacing="sm">
          {field('columns', 'count', 'Columns')}
          {field('rows', 'count', 'Rows')}
          {field('columns', 'gap', 'Column gap')}
          {field('rows', 'gap', 'Row gap')}
        </SimpleGrid>
        <Divider />
        <Stack gap="xs" role="group" aria-labelledby={marginsTitle}>
          <Text id={marginsTitle} size="sm" fw={600}>
            Margins
          </Text>
          <SimpleGrid cols={2} spacing="sm">
            {field('rows', 'before', 'Top')}
            {field('rows', 'after', 'Bottom')}
            {field('columns', 'before', 'Left')}
            {field('columns', 'after', 'Right')}
          </SimpleGrid>
        </Stack>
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
      </Stack>
    </form>
  );
}
