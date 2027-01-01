import { Stack, Text, TextInput } from '@mantine/core';
import type { ReactNode } from 'react';
import type { OpaqueItem } from '../model/dashboard';
import { settingState } from '../model/item-settings';
import { hasFormula, writtenPosition } from '../model/move-items';
import { whyNotWritable, type BoxKey } from '../model/unsupported-item';
import { typeName } from '../renderer/item-properties';
import { CONTROL_OFFSET, FieldRow } from './FieldRow';
import { rowValue } from './formula-row';
import { FormulaRow } from './FormulaRow';

const nothing = () => undefined;

/** Says what the editor cannot do with the item. */
export function UnsupportedNotice({ item }: { item: OpaqueItem }) {
  return (
    <>
      <Text size="sm">
        {typeof item.props['$type'] === 'string'
          ? `The editor does not support the type ${typeName(item)} yet.`
          : 'This item has no type, so the editor does not support it.'}
      </Text>
      {writtenPosition(item) === null && (
        <Text size="sm">
          The file gives no Left and Top numbers, so it cannot be moved or resized. It can be hidden
          and locked.
        </Text>
      )}
    </>
  );
}

/** A box or visibility setting of an item of an unknown type, around its usual field. */
export function UnsupportedField({
  item,
  name,
  settingKey,
  live,
  children,
}: {
  item: OpaqueItem;
  name: string;
  settingKey: BoxKey | 'Visible';
  live: boolean;
  /** The field that writes it. */
  children: ReactNode;
}) {
  const formula = hasFormula(item, settingKey);
  if (formula && live) {
    // The editor computes none of its formulas, so there is nothing to show in the field.
    return (
      <FormulaRow
        name={name}
        property={settingKey}
        button={null}
        hint="Set by a formula, which the editor cannot compute for this type of item"
        verbatim={false}
        open={false}
        onToggle={nothing}
        bare={false}
        passed={null}
        onRemove={null}
        unused={undefined}
        dimmed={false}
        {...rowValue(null, [], false)}
      />
    );
  }
  const blocked = settingKey === 'Visible' ? null : whyNotWritable(item, settingKey);
  if (blocked === null) {
    return (
      <Stack gap={0}>
        {children}
        {formula && (
          <Text size="xs" c="dimmed" ml={CONTROL_OFFSET}>
            Has a formula, shown in live mode.
          </Text>
        )}
      </Stack>
    );
  }
  const state = settingState(item, settingKey);
  const value = state.state === 'set' ? state.value : undefined;
  return (
    <FieldRow
      untouched={state.state === 'absent'}
      label={<Text size="xs">{name}</Text>}
      note={
        value !== undefined && typeof value !== 'number'
          ? `The file has ${JSON.stringify(value)}, which cannot be used.`
          : null
      }
      control={
        <TextInput
          size="xs"
          aria-label={name}
          disabled
          value={typeof value === 'number' ? String(value) : ''}
          placeholder="Not set"
        />
      }
      extra={null}
      reset={null}
    />
  );
}
