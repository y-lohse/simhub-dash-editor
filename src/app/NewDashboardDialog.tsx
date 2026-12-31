import { Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import { DASHBOARD_SIZE_RULE, parseDashboardSize } from '../model/new-dashboard';

export interface NewDashboardValues {
  name: string;
  width: number;
  height: number;
}

interface Props {
  opened: boolean;
  /** What is made: a dashboard, or a widget of the open one. */
  title: string;
  /** The name when it is settled already, by the folder it is made in; null to ask for it. */
  folderName: string | null;
  /** Why it cannot have the name; null when it can. */
  nameProblemOf: (name: string) => string | null;
  onCancel: () => void;
  onCreate: (values: NewDashboardValues) => void;
}

export function NewDashboardDialog({ opened, title, ...form }: Props) {
  const { onCancel } = form;
  return (
    <Modal
      opened={opened}
      onClose={onCancel}
      title={title}
      closeButtonProps={{ 'aria-label': 'Close' }}
      centered
    >
      {/* Mounted with the dialog, so that it starts empty each time. */}
      <Form {...form} />
    </Modal>
  );
}

function Form({ folderName, nameProblemOf, onCancel, onCreate }: Omit<Props, 'opened' | 'title'>) {
  const [typedName, setName] = useState('');
  const name = folderName ?? typedName;
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  // Nothing is called wrong before the user has tried to create.
  const [tried, setTried] = useState(false);
  const size = { width: parseDashboardSize(width), height: parseDashboardSize(height) };
  const nameProblem = nameProblemOf(name);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (nameProblem !== null || size.width === null || size.height === null) return;
        onCreate({ name, width: size.width, height: size.height });
      }}
    >
      <Stack>
        {folderName === null ? (
          <TextInput
            label="Name"
            data-autofocus
            autoComplete="off"
            spellCheck={false}
            value={name}
            error={tried ? nameProblem : null}
            onChange={(event) => {
              setName(event.currentTarget.value);
            }}
          />
        ) : (
          <Text style={{ overflowWrap: 'anywhere' }}>
            It is named “{folderName}”, after its folder, and saved there.
          </Text>
        )}
        <Group grow align="flex-start">
          <TextInput
            label="Width"
            data-autofocus={folderName === null ? undefined : true}
            inputMode="numeric"
            autoComplete="off"
            value={width}
            error={tried && size.width === null ? DASHBOARD_SIZE_RULE : null}
            onChange={(event) => {
              setWidth(event.currentTarget.value);
            }}
          />
          <TextInput
            label="Height"
            inputMode="numeric"
            autoComplete="off"
            value={height}
            error={tried && size.height === null ? DASHBOARD_SIZE_RULE : null}
            onChange={(event) => {
              setHeight(event.currentTarget.value);
            }}
          />
        </Group>
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit">Create</Button>
        </Group>
      </Stack>
    </form>
  );
}
