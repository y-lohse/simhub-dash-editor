import { Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { useState } from 'react';
import {
  DASHBOARD_SIZE_RULE,
  dashboardNameProblem,
  parseDashboardSize,
} from '../model/new-dashboard';

export interface NewDashboardValues {
  name: string;
  width: number;
  height: number;
}

interface Props {
  opened: boolean;
  onCancel: () => void;
  onCreate: (values: NewDashboardValues) => void;
}

export function NewDashboardDialog({ opened, onCancel, onCreate }: Props) {
  return (
    <Modal
      opened={opened}
      onClose={onCancel}
      title="New dashboard"
      closeButtonProps={{ 'aria-label': 'Close' }}
      centered
    >
      {/* Mounted with the dialog, so that it starts empty each time. */}
      <Form onCancel={onCancel} onCreate={onCreate} />
    </Modal>
  );
}

function Form({ onCancel, onCreate }: Omit<Props, 'opened'>) {
  const [name, setName] = useState('');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  // Nothing is called wrong before the user has tried to create.
  const [tried, setTried] = useState(false);
  const size = { width: parseDashboardSize(width), height: parseDashboardSize(height) };
  const nameProblem = dashboardNameProblem(name);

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
        <Group grow align="flex-start">
          <TextInput
            label="Width"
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
