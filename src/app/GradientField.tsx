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
  /** The brush; undefined when the item has none. */
  brush: JsonObject | undefined;
  /** Starts a new undo step. */
  onStart: () => void;
  /** Writes into the current step. */
  onChange: (update: (brush: JsonObject) => JsonObject) => void;
  onCancel: () => void;
}

/** A linear gradient's direction and colour stops. */
export function GradientField({ brush, onStart, onChange, onCancel }: Props) {
  const id = useId();
  const read = brush === undefined ? null : readGradient(brush);
  if (read === null || 'problem' in read) {
    return (
      <Text size="xs" c="dimmed">
        {read === null
          ? 'This item has no brush.'
          : `This brush cannot be edited here (${read.problem}). It is kept as it is.`}
      </Text>
    );
  }
  const once = (update: (brush: JsonObject) => JsonObject) => {
    onStart();
    onChange(update);
  };
  const { direction, stops } = read;

  return (
    <Stack gap={6}>
      <ChoiceField
        id={id}
        label="Direction"
        options={GRADIENT_DIRECTIONS.map(({ label }) => ({ value: label, label }))}
        value={direction}
        missing="Not set"
        styles={{}}
        onChoose={(value) => {
          once((current) => withDirection(current, String(value)));
        }}
      />
      {stops.map((stop, index) => {
        const name = `Stop ${String(index + 1)}`;
        const percent = Number((stop.offset * 100).toFixed(1));
        return (
          // By place: a stop has no identity of its own.
          <Box key={index} role="group" aria-label={name}>
            <Group gap={4} wrap="nowrap">
              <Box style={{ flex: 1, minWidth: 0 }}>
                <ColourField
                  id={`${id}-${String(index)}`}
                  label={`${name} colour`}
                  text={stop.color}
                  onStart={onStart}
                  onAccept={(color) => {
                    onChange((current) => withStop(current, index, { color }));
                  }}
                  onCancel={onCancel}
                  input={{}}
                />
              </Box>
              <Text size="xs" w={40} ta="right" style={{ flexShrink: 0 }}>
                {percent}%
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
              thumbLabel={`${name} position`}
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
    </Stack>
  );
}
