import { Text } from '@mantine/core';
import type { Screen } from '../model/dashboard';
import { ChoiceField, type ChoiceProps } from './ChoiceField';
import { screenLabel } from './ScreenList';

/** The screens of a file by name, writing the chosen one's index. */
export function ScreenField({
  screens,
  ...choice
}: Omit<ChoiceProps, 'options'> & {
  /** Null when the file is not known. */
  screens: readonly Screen[] | null;
}) {
  const { value } = choice;
  return (
    <>
      <ChoiceField
        {...choice}
        options={(screens ?? []).map((screen, index) => ({
          value: index,
          label: screenLabel(screen.Name, index),
        }))}
      />
      {screens !== null && typeof value === 'number' && screens[value] === undefined && (
        <Text size="xs" c="yellow">
          The widget file has no screen at index {value}.
        </Text>
      )}
    </>
  );
}
