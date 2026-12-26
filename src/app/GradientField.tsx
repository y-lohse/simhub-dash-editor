import { ActionIcon, Box, Button, Group, Slider, Stack, Text } from '@mantine/core';
import { useId } from 'react';
import type { JsonObject } from '../model/dashboard';
import {
  GRADIENT_DIRECTIONS,
  MIN_GRADIENT_STOPS,
  readGradient,
  withDirection,
  withNewStop,
  withoutStop,
  withStop,
} from '../model/gradient';
import { ChoiceField } from './ChoiceField';
import { ColourField } from './ColourField';

interface Props {
  /** The brush of each item; undefined for one that has none. */
  brushes: readonly (JsonObject | undefined)[];
  /** Starts a new undo step. */
  onStart: () => void;
  /** Writes into the current step, to each brush. */
  onChange: (update: (brush: JsonObject) => JsonObject) => void;
  onCancel: () => void;
}

/** The direction and colour stops of a linear gradient, or of several at once. */
export function GradientField({ brushes, onStart, onChange, onCancel }: Props) {
  const id = useId();
  const read = brushes.map((brush) => (brush === undefined ? null : readGradient(brush)));
  const gradients = read.flatMap((one) => (one === null || 'problem' in one ? [] : [one]));
  const [first] = gradients;
  if (first === undefined || gradients.length < read.length) {
    return (
      <Text size="xs" c="dimmed">
        {unreadable(read)}
      </Text>
    );
  }
  const once = (update: (brush: JsonObject) => JsonObject) => {
    onStart();
    onChange(update);
  };
  const { stops } = first;

  return (
    <Stack gap={6}>
      <ChoiceField
        id={id}
        label="Direction"
        options={GRADIENT_DIRECTIONS.map(({ label }) => ({ value: label, label }))}
        value={common(gradients.map(({ direction }) => direction))}
        missing="Mixed"
        styles={{}}
        onChoose={(value) => {
          once((current) => withDirection(current, String(value)));
        }}
      />
      {gradients.some((gradient) => gradient.stops.length !== stops.length) ? (
        <Text size="xs" c="dimmed">
          The brushes have different numbers of colour stops, so their stops are edited one item at
          a time.
        </Text>
      ) : (
        <>
          {stops.map((stop, index) => {
            const name = `Stop ${String(index + 1)}`;
            const color = common(gradients.map((one) => one.stops[index]?.color ?? ''));
            const offset = common(gradients.map((one) => one.stops[index]?.offset ?? 0));
            const percent = Number(((offset ?? stop.offset) * 100).toFixed(1));
            return (
              // By place: a stop has no identity of its own.
              <Box key={index} role="group" aria-label={name}>
                <Group gap={4} wrap="nowrap">
                  <Box style={{ flex: 1, minWidth: 0 }}>
                    <ColourField
                      id={`${id}-${String(index)}`}
                      label={`${name} colour`}
                      text={color ?? ''}
                      onStart={onStart}
                      onAccept={(value) => {
                        onChange((current) => withStop(current, index, { color: value }));
                      }}
                      onCancel={onCancel}
                      input={color === null ? { placeholder: 'Mixed' } : {}}
                    />
                  </Box>
                  <Text size="xs" w={40} ta="right" style={{ flexShrink: 0 }}>
                    {offset === null ? 'Mixed' : `${String(percent)}%`}
                  </Text>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="sm"
                    aria-label={`Remove ${name.toLowerCase()}`}
                    title={
                      stops.length > MIN_GRADIENT_STOPS
                        ? 'Remove'
                        : 'A gradient keeps at least two stops'
                    }
                    disabled={stops.length <= MIN_GRADIENT_STOPS}
                    onClick={() => {
                      once((current) => withoutStop(current, index));
                    }}
                  >
                    ×
                  </ActionIcon>
                </Group>
                <Slider
                  size="sm"
                  mx={8}
                  mt={4}
                  min={0}
                  max={100}
                  step={1}
                  value={percent}
                  label={null}
                  thumbLabel={`${name} position${offset === null ? ', mixed' : ''}`}
                  onPointerDown={onStart}
                  onKeyDown={(event) => {
                    if (!event.repeat) onStart();
                  }}
                  onChange={(value) => {
                    onChange((current) => withStop(current, index, { offset: value / 100 }));
                  }}
                />
              </Box>
            );
          })}
          <Button
            variant="default"
            size="compact-xs"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => {
              once(withNewStop);
            }}
          >
            Add stop
          </Button>
        </>
      )}
    </Stack>
  );
}

/** The value they all have; null when they differ. */
function common<T>(values: readonly T[]): T | null {
  const [first] = values;
  return first !== undefined && values.every((value) => value === first) ? first : null;
}

function unreadable(read: readonly (ReturnType<typeof readGradient> | null)[]): string {
  const [only] = read;
  if (read.length > 1) {
    const count = read.filter((one) => one === null || 'problem' in one).length;
    return `${String(count)} of ${String(read.length)} brushes cannot be edited here. They are all kept as they are.`;
  }
  return only === null || only === undefined || !('problem' in only)
    ? 'This item has no brush.'
    : `This brush cannot be edited here (${only.problem}). It is kept as it is.`;
}
