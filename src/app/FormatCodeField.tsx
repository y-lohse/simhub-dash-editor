import { Anchor, Box, Group, Input } from '@mantine/core';
import { useRef } from 'react';
import type { Gesture } from './history';

/** The format code of the open formula. */
export interface FormatField {
  /** As written; empty when the file has none. */
  readonly code: string;
  /** `missing`: there is no formula to hold a code. `locked`: the formula cannot be changed. */
  readonly state: 'editable' | 'missing' | 'locked';
  readonly onChange: (code: string, gesture: Gesture) => void;
}

interface Props {
  field: FormatField;
  /** What is wrong with the code; null when nothing is. */
  problem: string | null;
  onShowCodes: () => void;
}

/** Mount another one for another formula: the browser's own undo of the text goes with it. */
export function FormatCodeField({ field, problem, onShowCodes }: Props) {
  const { code, state, onChange } = field;
  // One undo step for what is typed while the field is entered.
  const gesture = useRef<Gesture>(Symbol());
  return (
    <Box px="sm" py={4} style={{ flexShrink: 0 }}>
      <Input.Wrapper size="xs" error={problem} errorProps={{ role: 'alert' }}>
        <Group wrap="nowrap" gap="xs">
          <Input
            size="xs"
            style={{ flex: 1, minWidth: 0 }}
            styles={{ input: { fontFamily: 'var(--mantine-font-family-monospace)' } }}
            aria-label="Format code"
            placeholder="Format code"
            error={problem !== null}
            autoComplete="off"
            spellCheck={false}
            value={code}
            disabled={state === 'missing'}
            readOnly={state === 'locked'}
            onFocus={() => {
              gesture.current = Symbol();
            }}
            onChange={(event) => {
              onChange(event.currentTarget.value, gesture.current);
            }}
          />
          <Anchor component="button" type="button" size="xs" onClick={onShowCodes}>
            Format codes
          </Anchor>
        </Group>
      </Input.Wrapper>
    </Box>
  );
}
