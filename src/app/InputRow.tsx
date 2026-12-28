import {
  Button,
  Group,
  NativeSelect,
  NumberInput,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core';
import { DateTimePicker } from '@mantine/dates';
import { useState } from 'react';
import { standardInputs } from '../formula/standard-inputs';
import type { InputUse } from '../model/input-finder';
import { inputLabel } from './input-groups';
import {
  formatDateTime,
  formatDuration,
  localDateTicks,
  parseDateTime,
  parseDuration,
} from './temporal-text';
import {
  CONTROL_TYPES,
  numberControl,
  sliderRange,
  startingValue,
  type ControlType,
  type TestValue,
} from './test-values';
import { WithSlider } from './WithSlider';

interface Props {
  input: InputUse;
  value: TestValue;
  isSet: boolean;
  onChange: (value: TestValue) => void;
  onReset: () => void;
}

const descriptions = new Map(standardInputs.map((input) => [input.fullName, input.description]));

export const CONTROL_LABELS: Record<ControlType, string> = {
  number: 'Number',
  boolean: 'True/false',
  text: 'Text',
  duration: 'Duration',
  date: 'Date',
};

/** One input of the panel: its name, its control and its reset. */
export function InputRow({ input, value, isSet, onChange, onReset }: Props) {
  const { name, type } = input;
  return (
    <Stack gap={4} role="group" aria-label={name}>
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Text size="sm" fw={500} title={name} style={{ overflowWrap: 'anywhere' }}>
          {inputLabel(name)}
        </Text>
        <Button
          size="compact-xs"
          variant="subtle"
          disabled={!isSet}
          aria-label={`Reset ${name}`}
          onClick={onReset}
        >
          Reset
        </Button>
      </Group>
      {descriptions.has(name) && (
        <Text size="xs" c="dimmed">
          {descriptions.get(name)}
        </Text>
      )}
      {type === 'unknown' && (
        <NativeSelect
          size="xs"
          label="Type (unknown to the editor)"
          aria-label={`Type of ${name}`}
          value={value.type}
          data={CONTROL_TYPES.map((control) => ({
            value: control,
            label: CONTROL_LABELS[control],
          }))}
          onChange={(event) => {
            const control = CONTROL_TYPES.find((c) => c === event.currentTarget.value);
            if (control !== undefined) onChange(startingValue(name, control));
          }}
        />
      )}
      <ValueControl name={name} type={type} value={value} onChange={onChange} />
    </Stack>
  );
}

/** The control of a value named `name` whose formula type is `type`. */
export function ValueControl({
  name,
  type,
  value,
  onChange,
}: {
  name: string;
  type: InputUse['type'];
  value: TestValue;
  onChange: (value: TestValue) => void;
}) {
  switch (value.type) {
    case 'number': {
      const control = numberControl(name);
      if (control.kind === 'switch') {
        // A value saved from another control is shown as it is until the switch is used.
        const other = value.value !== 0 && value.value !== 1;
        return (
          <Switch
            aria-label={name}
            label={other ? `${String(value.value)} (not 0 or 1)` : value.value === 1 ? 'On' : 'Off'}
            checked={value.value === 1}
            onChange={(event) => {
              onChange({ type: 'number', value: event.currentTarget.checked ? 1 : 0 });
            }}
          />
        );
      }
      const field = (
        <NumberInput
          w={110}
          size="xs"
          aria-label={name}
          allowDecimal={type !== 'integer'}
          decimalSeparator="."
          value={value.value}
          onChange={(number) => {
            if (typeof number === 'number') onChange({ type: 'number', value: number });
          }}
        />
      );
      if (control.kind !== 'slider') {
        return (
          <Group gap="sm" wrap="nowrap">
            {field}
          </Group>
        );
      }
      return (
        <WithSlider
          slider={{
            ...sliderRange(control, value.value),
            value: value.value,
            thumbLabel: `${name} slider`,
            onChange: (number) => {
              onChange({ type: 'number', value: number });
            },
          }}
        >
          {field}
        </WithSlider>
      );
    }
    case 'boolean':
      return (
        <Switch
          aria-label={name}
          label={value.value ? 'True' : 'False'}
          checked={value.value}
          onChange={(event) => {
            onChange({ type: 'boolean', value: event.currentTarget.checked });
          }}
        />
      );
    case 'text':
      return (
        <TextInput
          size="xs"
          aria-label={name}
          value={value.value}
          onChange={(event) => {
            onChange({ type: 'text', value: event.currentTarget.value });
          }}
        />
      );
    case 'duration':
      return (
        <DurationField
          name={name}
          ticks={value.ticks}
          onChange={(ticks) => {
            onChange({ type: 'duration', ticks });
          }}
        />
      );
    case 'date':
      return (
        <Group gap="sm" wrap="nowrap">
          <DateTimePicker
            style={{ flex: 1 }}
            size="xs"
            aria-label={name}
            withSeconds
            valueFormat="YYYY-MM-DD HH:mm:ss"
            disabled={value.now}
            value={value.now ? null : formatDateTime(value.ticks)}
            placeholder={value.now ? 'Now' : undefined}
            onChange={(text) => {
              const ticks = text === null ? undefined : parseDateTime(text);
              if (ticks !== undefined) onChange({ type: 'date', now: false, ticks });
            }}
          />
          <Switch
            aria-label={`${name} is now`}
            label="Now"
            checked={value.now}
            onChange={(event) => {
              onChange(
                event.currentTarget.checked
                  ? { type: 'date', now: true }
                  : { type: 'date', now: false, ticks: localDateTicks(new Date()) },
              );
            }}
          />
        </Group>
      );
  }
}

/** A `m:ss.fff` field that keeps what is typed and passes on each valid duration. */
function DurationField({
  name,
  ticks,
  onChange,
}: {
  name: string;
  ticks: bigint;
  onChange: (ticks: bigint) => void;
}) {
  const [draft, setDraft] = useState({ text: formatDuration(ticks), ticks });
  // A change from outside (a reset) replaces what was typed.
  const text = draft.ticks === ticks ? draft.text : formatDuration(ticks);
  return (
    <TextInput
      size="xs"
      aria-label={name}
      value={text}
      error={parseDuration(text) === undefined ? 'Use m:ss.fff, e.g. 1:23.456' : undefined}
      onChange={(event) => {
        const typed = event.currentTarget.value;
        const parsed = parseDuration(typed);
        setDraft({ text: typed, ticks: parsed ?? ticks });
        if (parsed !== undefined) onChange(parsed);
      }}
    />
  );
}
