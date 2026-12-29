import { Button, Group, Stack, Table, Text } from '@mantine/core';
import { useState } from 'react';
import { createDefaultLeaderboardField, type LeaderboardCar } from '../formula/leaderboard-field';
import { formatOptionalDuration } from './car-fields';
import { CarEditor } from './CarEditor';
import { addCar, makePlayer, moveCar, removeCar, updateCar } from './field-of-cars';
import { SectionHeader } from './SectionHeader';

interface Props {
  field: readonly LeaderboardCar[];
  onChange: (field: readonly LeaderboardCar[]) => void;
}

/** The field of cars the leaderboard functions read, in leaderboard row order. */
export function CarsTab({ field, onChange }: Props) {
  const [selected, setSelected] = useState<number | null>(null);
  const car = selected === null ? undefined : field[selected];
  return (
    <Stack gap="sm">
      <SectionHeader
        title="Cars"
        addLabel="Add a car"
        onAdd={() => {
          onChange(addCar(field));
          setSelected(field.length);
        }}
      />
      <Group justify="flex-end">
        <Button
          size="xs"
          variant="light"
          onClick={() => {
            onChange(createDefaultLeaderboardField());
            setSelected(null);
          }}
        >
          Regenerate field
        </Button>
      </Group>
      {field.length === 0 ? (
        <Text size="sm">The field is empty.</Text>
      ) : (
        <Table.ScrollContainer minWidth={420} type="native">
          <Table
            fz="xs"
            verticalSpacing={4}
            horizontalSpacing={6}
            highlightOnHover
            aria-label="Cars"
          >
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Pos</Table.Th>
                <Table.Th>Name</Table.Th>
                <Table.Th>Class</Table.Th>
                <Table.Th>Best lap</Table.Th>
                <Table.Th>Last lap</Table.Th>
                <Table.Th>Gap</Table.Th>
                <Table.Th>Pit</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {field.map((row, index) => (
                <Table.Tr
                  key={index}
                  tabIndex={0}
                  aria-selected={index === selected}
                  data-player={row.isPlayer || undefined}
                  bg={row.isPlayer ? 'var(--mantine-primary-color-light)' : undefined}
                  fw={index === selected ? 700 : undefined}
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    setSelected(index);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelected(index);
                    }
                  }}
                >
                  <Table.Td>{row.position}</Table.Td>
                  <Table.Td>{row.name ?? '—'}</Table.Td>
                  <Table.Td>{row.className ?? '—'}</Table.Td>
                  <Table.Td>{formatOptionalDuration(row.bestLapTime) || '—'}</Table.Td>
                  <Table.Td>{formatOptionalDuration(row.lastLapTime) || '—'}</Table.Td>
                  <Table.Td>{row.gapToLeader === null ? '—' : row.gapToLeader.toFixed(3)}</Table.Td>
                  <Table.Td>{row.inPit === null ? '—' : row.inPit ? 'Yes' : 'No'}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {selected !== null && car !== undefined && (
        <CarEditor
          key={selected}
          car={car}
          carCount={field.length}
          onChange={(edited) => {
            onChange(updateCar(field, selected, edited));
          }}
          onMove={(position) => {
            onChange(moveCar(field, selected, position));
            setSelected(Math.min(position, field.length) - 1);
          }}
          onMakePlayer={() => {
            onChange(makePlayer(field, selected));
          }}
          onRemove={() => {
            onChange(removeCar(field, selected));
            setSelected(null);
          }}
          onClose={() => {
            setSelected(null);
          }}
        />
      )}
    </Stack>
  );
}
