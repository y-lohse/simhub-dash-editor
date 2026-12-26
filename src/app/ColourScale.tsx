// The choice between a formula that gives a colour and a colour scale, and the scale's fields.
import { ActionIcon, Box, Button, SegmentedControl, Text } from '@mantine/core';
import { useId, useMemo, useRef } from 'react';
import { readColorText } from '../formula/color-text';
import { formatColor } from '../model/color';
import type { ColorGradientBindingProps, Item } from '../model/dashboard';
import {
  middleAdded,
  startingScale,
  withColourScale,
  withoutColourScale,
  withScaleSettings,
  type ScaleSettings,
} from '../model/edit-colour-scale';
import { scaleColour, scaleStrip, stripPlace } from './colour-scale-strip';
import { ColourField } from './ColourField';
import { DraftField } from './DraftField';
import type { Gesture } from './history';
import { evaluateMaths } from './maths';
import { pickerColor } from './picker-color';

/** The colour scale of the open formula. */
export interface ScaleField {
  /** `missing`: there is no formula to scale. `locked`: the formula cannot be changed. */
  readonly state: 'editable' | 'missing' | 'locked';
  /** Null while the formula gives the colour itself. */
  readonly scale: ColorGradientBindingProps | null;
  /** The formula's result as a number; null when it is none. */
  readonly number: number | null;
  /** Changes the item of the open formula, in the undo step of `gesture`. */
  readonly rewrite: (update: (item: Item, property: string) => Item, gesture: Gesture) => void;
}

/** The height the fields take beside what the formula editor otherwise has. */
export const CHOICE_HEIGHT = 36;
export const SCALE_HEIGHT = 160;

const CHOICES = [
  { value: 'colour', label: 'Formula gives a colour' },
  { value: 'scale', label: 'Colour scale' },
];

const ROW = {
  display: 'grid',
  gridTemplateColumns: '3rem minmax(0, 8rem) minmax(0, 6rem) 1.4rem',
  alignItems: 'start',
  gap: 6,
} as const;

/** Mount another one for another formula: what is half typed goes with it. */
export function ColourScale({ field }: { field: ScaleField }) {
  const { state, scale, number, rewrite } = field;
  return (
    <Box px="sm" py={4}>
      <SegmentedControl
        size="xs"
        aria-label="How the formula gives the colour"
        data={CHOICES}
        value={scale === null ? 'colour' : 'scale'}
        disabled={state !== 'editable'}
        onChange={(value) => {
          rewrite(
            (item, property) =>
              value === 'scale'
                ? withColourScale(item, property, startingScale(number))
                : withoutColourScale(item, property),
            Symbol(),
          );
        }}
      />
      {scale !== null && (
        <Box
          component="fieldset"
          aria-label="Colour scale"
          disabled={state === 'locked'}
          m={0}
          p={0}
          pt={6}
          style={{ border: 0, minWidth: 0 }}
        >
          <Strip scale={scale} number={number} />
          <Box style={{ display: 'flex', flexDirection: 'column', gap: 4 }} pt={6}>
            <StopRow
              label="Start"
              colourKey="StartColor"
              valueKey="StartColorValue"
              scale={scale}
              rewrite={rewrite}
            />
            {scale.EnableMiddleColor === true ? (
              <StopRow
                label="Middle"
                colourKey="MiddleColor"
                valueKey="MiddleColorValue"
                scale={scale}
                rewrite={rewrite}
              />
            ) : (
              <Box>
                <Button
                  size="compact-xs"
                  variant="default"
                  onClick={() => {
                    rewrite(
                      (item, property) => withScaleSettings(item, property, middleAdded(scale)),
                      Symbol(),
                    );
                  }}
                >
                  Add middle colour
                </Button>
              </Box>
            )}
            <StopRow
              label="End"
              colourKey="EndColor"
              valueKey="EndColorValue"
              scale={scale}
              rewrite={rewrite}
            />
          </Box>
        </Box>
      )}
    </Box>
  );
}

const CHECKERS = 'conic-gradient(#888 25%, #fff 0 50%, #888 0 75%, #fff 0)';

function Strip({ scale, number }: { scale: ColorGradientBindingProps; number: number | null }) {
  const strip = useMemo(() => scaleStrip(scale), [scale]);
  const gradient = useMemo(() => {
    if (strip === null) return null;
    const width = 100 / strip.colours.length;
    const bands = strip.colours.map(
      (colour, i) => `${pickerColor(colour)} ${String(i * width)}% ${String((i + 1) * width)}%`,
    );
    return `linear-gradient(to right, ${bands.join(', ')})`;
  }, [strip]);
  if (strip === null || gradient === null) {
    return (
      <Text size="xs" c="dimmed">
        The scale gives no colour.
      </Text>
    );
  }
  const colour = number === null ? null : scaleColour(scale, number);
  return (
    <Box pos="relative" maw="25rem">
      <Box
        role="img"
        aria-label={
          colour === null
            ? 'Colours of the scale'
            : `Colours of the scale; the result ${String(number)} gives ${colour}`
        }
        h={18}
        style={{
          backgroundImage: `${gradient}, ${CHECKERS}`,
          backgroundSize: '100% 100%, 12px 12px',
          border: '1px solid var(--mantine-color-default-border)',
        }}
      />
      {number !== null && colour !== null && (
        <Box
          data-testid="result-marker"
          pos="absolute"
          top={-2}
          bottom={-2}
          w={3}
          bg="white"
          style={{
            left: `calc(${String(stripPlace(strip, number) * 100)}% - 1.5px)`,
            outline: '1px solid black',
          }}
        />
      )}
    </Box>
  );
}

interface StopProps {
  label: 'Start' | 'Middle' | 'End';
  colourKey: 'StartColor' | 'MiddleColor' | 'EndColor';
  valueKey: 'StartColorValue' | 'MiddleColorValue' | 'EndColorValue';
  scale: ColorGradientBindingProps;
  rewrite: ScaleField['rewrite'];
}

/** The colour of one stop and the number it stands for. */
function StopRow({ label, colourKey, valueKey, scale, rewrite }: StopProps) {
  const colourId = useId();
  const valueId = useId();
  const colourEdit = useScaleEdit(rewrite);
  const valueEdit = useScaleEdit(rewrite);
  const written = scale[colourKey] ?? '';
  // Any form SimHub reads is shown as the field writes it.
  const read = readColorText(written);
  const value = scale[valueKey];
  return (
    <Box style={ROW}>
      <Text size="xs" lh="30px">
        {label}
      </Text>
      <ColourField
        id={colourId}
        label={`${label} colour`}
        text={read === null ? written : formatColor(read)}
        onStart={colourEdit.start}
        onAccept={(colour) => {
          colourEdit.write({ [colourKey]: colour });
        }}
        onCancel={colourEdit.restore}
        input={{}}
      />
      <DraftField
        id={valueId}
        label={`${label} value`}
        text={value === undefined ? '' : String(value)}
        refusal="Not a number"
        parse={evaluateMaths}
        onStart={valueEdit.start}
        onAccept={(typed) => {
          valueEdit.write({ [valueKey]: Number(typed) });
        }}
        onCancel={valueEdit.restore}
        input={{ placeholder: 'Value' }}
      />
      {label === 'Middle' && (
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          mt={4}
          aria-label="Remove middle colour"
          title="Remove middle colour"
          onClick={() => {
            rewrite(
              (item, property) => withScaleSettings(item, property, { EnableMiddleColor: false }),
              Symbol(),
            );
          }}
        >
          ×
        </ActionIcon>
      )}
    </Box>
  );
}

/** The writes of one field, as `useSettingEdit` makes them: one step from each `start`. */
function useScaleEdit(rewrite: ScaleField['rewrite']) {
  const session = useRef<{ gesture: Gesture; before: Item | null }>({
    gesture: Symbol(),
    before: null,
  });
  return {
    start: () => {
      session.current = { gesture: Symbol(), before: null };
    },
    write: (settings: ScaleSettings) => {
      const started = session.current;
      rewrite((item, property) => {
        const next = withScaleSettings(item, property, settings);
        if (next !== item) started.before ??= item;
        return next;
      }, started.gesture);
    },
    restore: () => {
      const started = session.current;
      rewrite((item) => started.before ?? item, started.gesture);
    },
  };
}
