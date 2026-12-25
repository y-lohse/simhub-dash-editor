import { Button, Group, List, Modal, ScrollArea, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import type { WidgetPlan } from './widget-plan';

interface Props {
  /** Null while there is nothing to turn into one. */
  plan: WidgetPlan | null;
  /** Why the widget cannot have the name; null when it can. */
  nameProblemOf: (name: string) => string | null;
  onCancel: () => void;
  onCreate: (name: string) => void;
}

/** Asks for the widget's name, and says beforehand what may not stay as it is. */
export function TurnIntoWidgetDialog({ plan, nameProblemOf, onCancel, onCreate }: Props) {
  // Kept while the dialog closes, so that its words stay.
  const [shown, setShown] = useState(plan);
  if (plan !== null && plan !== shown) setShown(plan);
  return (
    <Modal
      opened={plan !== null}
      onClose={onCancel}
      title="Turn into a widget"
      closeButtonProps={{ 'aria-label': 'Close' }}
      centered
      size="lg"
    >
      {/* Mounted with the dialog, so that it starts empty each time. */}
      {shown !== null && (
        <Form plan={shown} nameProblemOf={nameProblemOf} onCancel={onCancel} onCreate={onCreate} />
      )}
    </Modal>
  );
}

function Form({ plan, nameProblemOf, onCancel, onCreate }: Props & { plan: WidgetPlan }) {
  const [name, setName] = useState('');
  // Nothing is called wrong before the user has tried to create.
  const [tried, setTried] = useState(false);
  const problem = nameProblemOf(name);
  const { width, height } = plan.selection.box;
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (problem === null) onCreate(name);
      }}
    >
      <Stack>
        <TextInput
          label="Name"
          description={`The widget will be ${String(width)} × ${String(height)}, the size of the selection.`}
          data-autofocus
          autoComplete="off"
          spellCheck={false}
          value={name}
          error={tried ? problem : null}
          onChange={(event) => {
            setName(event.currentTarget.value);
          }}
        />
        {(plan.changes.length > 0 || plan.formulas.length > 0) && (
          <ScrollArea.Autosize mah="40vh">
            <Stack gap="xs">
              {plan.changes.length > 0 && (
                <>
                  <Text size="sm">The screen may not stay the same:</Text>
                  <List size="sm" aria-label="Changes" style={{ overflowWrap: 'anywhere' }}>
                    {plan.changes.map((change) => (
                      <List.Item key={change}>{change}</List.Item>
                    ))}
                  </List>
                </>
              )}
              {plan.formulas.length > 0 && (
                <>
                  <Text size="sm">
                    These formulas stay as they are, and may give something else in the widget:
                  </Text>
                  <List size="sm" aria-label="Formulas" style={{ overflowWrap: 'anywhere' }}>
                    {plan.formulas.map(({ place, reason }) => (
                      <List.Item key={`${place}: ${reason}`}>
                        {place}: {reason}.
                      </List.Item>
                    ))}
                  </List>
                </>
              )}
            </Stack>
          </ScrollArea.Autosize>
        )}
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
