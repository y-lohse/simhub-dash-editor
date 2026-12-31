import { Box, Stack, Text, Title } from '@mantine/core';
import { memo, type ReactNode } from 'react';
import { settingChange } from './field-value';
import { CONTROL_OFFSET, FieldRow } from './FieldRow';
import { SettingField } from './SettingField';
import { settingName, SettingSections } from './SettingSections';
import type { Setting } from './setting-table';
import { countFormulas, sharedSettings } from './shared-settings';
import { typeCounts } from './type-label';
import { useActionPick } from './use-action-pick';
import type { SeveralItems } from './use-inspected-items';
import type { OnEdit } from './use-setting-edit';

interface Props {
  inspected: SeveralItems;
  live: boolean;
  onEdit: OnEdit;
  /** The ids of the unfolded sections. */
  open: string[];
  onOpenChange: (open: string[]) => void;
}

/** The settings several selected items share. It shows no live results, so no frame draws it again. */
export const SeveralPanel = memo(function SeveralPanel({
  inspected,
  live,
  onEdit,
  open,
  onOpenChange,
}: Props) {
  const items = inspected.map(({ item }) => item);
  // Tells the selection, so that nothing typed for one is kept for another.
  const key = inspected.map((one) => one.key).join('\n');
  const action = useActionPick(key, items);
  const settings = sharedSettings(items, action.choice);
  const types = typeCounts(items);
  const count = String(items.length);
  const formulas = new Map(
    settings.map((setting) => [setting, countFormulas(inspected, setting.key)]),
  );
  const formulasOf = (setting: Setting) => formulas.get(setting) ?? 0;

  const field = (setting: Setting): ReactNode => {
    const name = settingName(setting);
    const bound = formulasOf(setting);
    if (bound > 0 && live) {
      return (
        <Box key={setting.key} role="group" aria-label={name}>
          <FieldRow
            untouched={false}
            label={<Text size="xs">{setting.label}</Text>}
            note={null}
            control={
              <Text size="xs" c="dimmed">
                {`Set by a formula on ${String(bound)} of ${count} items.`}
              </Text>
            }
            extra={null}
            reset={null}
          />
        </Box>
      );
    }
    return (
      <Stack key={setting.key} gap={0}>
        <SettingField
          targets={inspected}
          settings={[setting]}
          label={name}
          shortLabel={setting.label}
          onEdit={onEdit}
          extra={null}
          {...(setting.control === 'action' ? { action } : {})}
        />
        {bound > 0 && (
          <Text size="xs" c="dimmed" ml={setting.section === 'typography' ? 0 : CONTROL_OFFSET}>
            {`${String(bound)} of ${count} items ${bound === 1 ? 'has' : 'have'} a formula, shown in live mode.`}
          </Text>
        )}
      </Stack>
    );
  };

  return (
    <Stack key={key} gap="md" aria-label="Inspected items">
      <div>
        <Title order={2} fz="md">
          {`${count} items selected`}
        </Title>
        <Text size="sm" aria-label="Types" style={{ overflowWrap: 'anywhere' }}>
          {[...types].map(([type, number]) => `${type} (${String(number)})`).join(', ')}
        </Text>
        <Text size="xs" c="dimmed">
          Select a single item to add or edit a formula.
        </Text>
      </div>
      <SettingSections
        settings={settings}
        ownTitle={[...types.keys()].join(' and ')}
        marked={(setting) =>
          items.some((item) => settingChange(item, setting, formulasOf(setting) > 0).marked)
        }
        together={(set) => !(live && set.some((setting) => formulasOf(setting) > 0))}
        field={field}
        setField={(set, toggle) => (
          <SettingField
            targets={inspected}
            settings={set}
            label={set[0].set ?? ''}
            shortLabel={set[0].set ?? ''}
            onEdit={onEdit}
            extra={toggle}
          />
        )}
        afterOwn={null}
        open={open}
        onOpenChange={onOpenChange}
      />
    </Stack>
  );
});
