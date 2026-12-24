import { Code, Stack, Text } from '@mantine/core';
import type { DashboardVariables } from '../model/dashboard';

/** The variables a widget item passes to its widget, read-only. */
export function PassedValues({ variables }: { variables: DashboardVariables | undefined }) {
  const passed = variables?.DashboardVariables ?? [];
  return (
    <Stack gap={4} role="group" aria-label="Values passed to the widget">
      <Text size="xs" fw={600}>
        Values passed to the widget
      </Text>
      {passed.length === 0 ? (
        <Text size="xs" c="dimmed">
          None.
        </Text>
      ) : (
        passed.map((variable, index) => (
          <div key={index}>
            <Text size="xs" style={{ overflowWrap: 'anywhere' }}>
              {variable.VariableName ?? '(no name)'}
            </Text>
            <Code block style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {variable.ValueExpression?.Expression ?? '(no formula)'}
            </Code>
          </div>
        ))
      )}
    </Stack>
  );
}
