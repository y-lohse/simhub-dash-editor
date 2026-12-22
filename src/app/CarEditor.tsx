import {
  Button,
  Group,
  Input,
  NativeSelect,
  NumberInput,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import type { LeaderboardCar } from '../formula/leaderboard-field';
import {
  CAR_FIELDS,
  formatGameData,
  formatOptionalDuration,
  formatSectors,
  parseGameData,
  parseOptionalDuration,
  parseSectors,
  SECTOR_SERIES,
  withDuration,
  withFlag,
  withNumber,
  withSectors,
  withText,
  type CarField,
} from './car-fields';

interface Props {
  car: LeaderboardCar;
  carCount: number;
  onChange: (car: LeaderboardCar) => void;
  onMove: (position: number) => void;
  onMakePlayer: () => void;
  onRemove: () => void;
  onClose: () => void;
}

/** Every field of one car of the field, for editing. */
export function CarEditor({
  car,
  carCount,
  onChange,
  onMove,
  onMakePlayer,
  onRemove,
  onClose,
}: Props) {
  const title = `Car ${String(car.position)}${car.name === null ? '' : `: ${car.name}`}`;
  return (
    <Stack gap="xs" role="group" aria-label="Car fields">
      <Group justify="space-between" wrap="nowrap">
        <Title order={4}>{title}</Title>
        <Button size="compact-xs" variant="subtle" onClick={onClose}>
          Close
        </Button>
      </Group>
      <Group gap="xs">
        <Button size="xs" variant="light" disabled={car.isPlayer} onClick={onMakePlayer}>
          {car.isPlayer ? 'This car is the player' : 'Make player'}
        </Button>
        <Button size="xs" variant="light" color="red" onClick={onRemove}>
          Remove car
        </Button>
      </Group>
      <Text size="xs" c="dimmed">
        Times are m:ss.fff. An empty field has no value.
      </Text>
      <NativeSelect
        size="xs"
        label="Position"
        description="The car's row: changing it moves the car."
        value={String(car.position)}
        data={Array.from({ length: carCount }, (_, index) => String(index + 1))}
        onChange={(event) => {
          onMove(Number(event.currentTarget.value));
        }}
      />
      <TextInput
        size="xs"
        label="Class position"
        description="Follows the rows of the car's class."
        value={String(car.classPosition)}
        readOnly
      />
      <Switch
        size="xs"
        label="Available"
        checked={car.available}
        onChange={(event) => {
          onChange({ ...car, available: event.currentTarget.checked });
        }}
      />
      {CAR_FIELDS.map((field) => (
        <FieldControl key={field.key} field={field} car={car} onChange={onChange} />
      ))}
      {SECTOR_SERIES.map(({ key, label }) => (
        <ParsedTextField
          key={key}
          label={label}
          hint="Comma-separated m:ss.fff, e.g. 0:29.400, , 0:30.100"
          value={car.sectors[key]}
          format={formatSectors}
          parse={parseSectors}
          onChange={(sectors) => {
            onChange(withSectors(car, key, sectors));
          }}
        />
      ))}
      <ParsedTextField
        label="Game-specific data"
        hint="One key=value per line, keys once each"
        multiline
        value={car.gameSpecificData}
        format={formatGameData}
        parse={parseGameData}
        onChange={(gameSpecificData) => {
          onChange({ ...car, gameSpecificData });
        }}
      />
    </Stack>
  );
}

function FieldControl({
  field,
  car,
  onChange,
}: {
  field: CarField;
  car: LeaderboardCar;
  onChange: (car: LeaderboardCar) => void;
}) {
  switch (field.kind) {
    case 'text':
      return (
        <TextInput
          size="xs"
          label={field.label}
          value={car[field.key] ?? ''}
          onChange={(event) => {
            onChange(withText(car, field.key, event.currentTarget.value));
          }}
        />
      );
    case 'number':
      return (
        <NumberInput
          size="xs"
          label={field.label}
          allowDecimal={!field.integer}
          decimalSeparator="."
          value={car[field.key] ?? ''}
          onChange={(value) => {
            if (typeof value === 'number') onChange(withNumber(car, field.key, value));
            else if (value === '') onChange(withNumber(car, field.key, null));
          }}
        />
      );
    case 'duration':
      return (
        <ParsedTextField
          label={field.label}
          hint="Use m:ss.fff, e.g. 1:23.456"
          value={car[field.key]}
          format={formatOptionalDuration}
          parse={parseOptionalDuration}
          onChange={(ticks) => {
            onChange(withDuration(car, field.key, ticks));
          }}
        />
      );
    case 'flag': {
      const value = car[field.key];
      return (
        <Input.Wrapper size="xs" label={field.label}>
          <SegmentedControl
            size="xs"
            fullWidth
            aria-label={field.label}
            value={value === null ? 'none' : String(value)}
            data={[
              { value: 'true', label: 'Yes' },
              { value: 'false', label: 'No' },
              { value: 'none', label: 'No value' },
            ]}
            onChange={(choice) => {
              onChange(withFlag(car, field.key, choice === 'none' ? null : choice === 'true'));
            }}
          />
        </Input.Wrapper>
      );
    }
  }
}

/** A text field that keeps what is typed and passes on each text that reads as a value. */
function ParsedTextField<T>({
  label,
  hint,
  multiline,
  value,
  format,
  parse,
  onChange,
}: {
  label: string;
  hint: string;
  multiline?: boolean;
  value: T;
  format: (value: T) => string;
  parse: (text: string) => T | undefined;
  onChange: (value: T) => void;
}) {
  const [draft, setDraft] = useState({ text: format(value), value });
  // A change from outside (another car, a regenerated field) replaces what was typed.
  const text = Object.is(draft.value, value) ? draft.text : format(value);
  const props = {
    size: 'xs',
    label,
    value: text,
    error: parse(text) === undefined ? hint : undefined,
    onChange: (event: { currentTarget: { value: string } }) => {
      const typed = event.currentTarget.value;
      const parsed = parse(typed);
      setDraft({ text: typed, value: parsed === undefined ? value : parsed });
      if (parsed !== undefined) onChange(parsed);
    },
  };
  return multiline === true ? (
    <Textarea autosize minRows={2} {...props} />
  ) : (
    <TextInput {...props} />
  );
}
