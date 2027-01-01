import { ActionIcon, Box, ColorSwatch, Group, Input, Text, VisuallyHidden } from '@mantine/core';
import { memo, useEffect, useId, useRef } from 'react';
import { FieldRow } from './FieldRow';
import { FormulaButton } from './FormulaButton';
import type { RowValue } from './formula-row';
import { pickerColor } from './picker-color';
import { UnusedLabel } from './UnusedLabel';

interface Props extends RowValue {
  name: string;
  /** What `onToggle` is given. */
  property: string;
  /** The name ƒ says; null for a row without the button. */
  button: string | null;
  /** Whether that name holds one the user wrote, whose capitals stay. */
  verbatim: boolean;
  /** False for a value without a formula, such as a widget's own, which ƒ gives one. */
  has?: boolean;
  /** Said before the value in the tooltip; null when there is nothing to explain. */
  hint?: string | null;
  /** Whether its formula is the one in the editor. */
  open: boolean;
  onToggle: (property: string) => void;
  /** Laid out as a typography setting, whose name is not on screen. */
  bare: boolean;
  /** The place of a passed value, which × takes away; null for a setting. */
  passed: number | null;
  onRemove: ((index: number) => void) | null;
  /** Marks a passed value with no effect, as `UnusedLabel` takes it; undefined for one with. */
  unused: string | null | undefined;
  dimmed: boolean;
}

/**
 * A setting with a formula: its name, what it gets now, and ƒ. Memoised, as the panel renders again
 * with every new result.
 */
export const FormulaRow = memo(function FormulaRow({
  name,
  property,
  button,
  verbatim,
  has = true,
  hint = null,
  open,
  onToggle,
  bare,
  passed,
  onRemove,
  unused,
  dimmed,
  text,
  swatch,
  failure,
  tooltip,
}: Props) {
  const id = useId();
  const failureId = useId();
  const row = useRef<HTMLDivElement>(null);
  // It may have been opened from the canvas, with the row out of view.
  useEffect(() => {
    if (open) row.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);
  const remove = `Stop passing ${name}`;
  const title = [bare ? name : '', hint ?? '', tooltip].filter((part) => part !== '').join(': ');
  const field = (
    <>
      <Input
        id={id}
        size="xs"
        variant="filled"
        readOnly
        value={text}
        title={title}
        aria-label={bare ? name : undefined}
        error={failure !== null}
        aria-describedby={failure === null ? undefined : failureId}
        opacity={dimmed ? 0.5 : 1}
        styles={{ input: { textOverflow: 'ellipsis', cursor: 'default' } }}
        {...(swatch === null
          ? {}
          : { leftSection: <ColorSwatch color={pickerColor(swatch)} size={14} radius="sm" /> })}
      />
      {failure !== null && <VisuallyHidden id={failureId}>{failure}</VisuallyHidden>}
    </>
  );
  const formula = button !== null && (
    <FormulaButton
      name={button}
      verbatim={verbatim}
      has={has}
      open={open}
      onClick={() => {
        onToggle(property);
      }}
    />
  );
  if (bare) {
    return (
      <Group ref={row} gap={2} wrap="nowrap" align="flex-start">
        <Box style={{ flex: 1, minWidth: 0 }}>{field}</Box>
        <Box mt={4}>{formula}</Box>
      </Group>
    );
  }
  return (
    <Box ref={row}>
      <FieldRow
        untouched={false}
        label={
          <>
            <Text component="label" htmlFor={id} size="xs" style={{ overflowWrap: 'anywhere' }}>
              {name}
            </Text>
            {unused !== undefined && <UnusedLabel reason={unused} />}
          </>
        }
        control={field}
        note={null}
        extra={formula}
        reset={
          passed === null || onRemove === null ? null : (
            <ActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              aria-label={remove}
              title={remove}
              onClick={() => {
                onRemove(passed);
              }}
            >
              ×
            </ActionIcon>
          )
        }
      />
    </Box>
  );
});
