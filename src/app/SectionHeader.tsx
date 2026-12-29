import { Group, Title } from '@mantine/core';
import { AddButton } from './AddButton';

/** The title of a list that can be added to, with the “+” at its right. */
export function SectionHeader({
  title,
  addLabel,
  onAdd,
}: {
  title: string;
  addLabel: string;
  onAdd: () => void;
}) {
  return (
    <Group wrap="nowrap" gap={4} mt="xs">
      <Title order={2} fz="sm" style={{ flex: 1, minWidth: 0 }}>
        {title}
      </Title>
      <AddButton label={addLabel} onClick={onAdd} />
    </Group>
  );
}
