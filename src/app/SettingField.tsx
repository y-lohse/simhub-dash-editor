import { Box, Group, Switch, Text } from '@mantine/core';
import { memo, useContext, useId, type ReactNode } from 'react';
import type { Item } from '../model/dashboard';
import { withBrush } from '../model/gradient';
import type { SettingValue } from '../model/item-settings';
import { widgetFileNamed } from '../model/widget-files';
import { ChoiceField } from './ChoiceField';
import { ColourField } from './ColourField';
import { ActionField } from './ActionField';
import { DraftField } from './DraftField';
import { DragLabel } from './DragLabel';
import { FieldRow } from './FieldRow';
import { fieldValue, type FieldValue } from './field-value';
import { FontField } from './FontField';
import { GradientField } from './GradientField';
import { ImageField } from './ImageField';
import { withLineEndingsOf } from './line-endings';
import { MultilineField } from './MultilineField';
import { NumberSettingField } from './NumberSettingField';
import { ResetButton } from './ResetButton';
import { ScreenField } from './ScreenField';
import type { EditedItem } from './setting-step';
import { WidgetFileField } from './WidgetFileField';
import { WidgetFilesContext } from './widget-context';
import type { Setting } from './setting-table';
import type { ActionPick } from './use-action-pick';
import { useSettingEdit, type OnEdit, type SettingEdit } from './use-setting-edit';
import type { Edit } from './open-document';
import { TypographyChoice } from './TypographyChoice';
import { WeightField } from './WeightField';

interface Props {
  /** The items it edits together, all of one screen. */
  targets: readonly [EditedItem, ...EditedItem[]];
  /** One setting, or those of a set changed together: they share their control. */
  settings: readonly [Setting, ...Setting[]];
  /** Its name for assistive technology, and on screen when `shortLabel` is the same. */
  label: string;
  shortLabel: string;
  onEdit: OnEdit;
  /** Shown after the control. */
  extra: ReactNode;
  /** The action chosen, for the row that chooses a button's. */
  action?: ActionPick;
}

/**
 * One row of the panel. The panel renders again with every new result of a formula, up to 60 times a
 * second, so a row renders again only when what it is given changes.
 */
export const SettingField = memo(
  Field,
  (a, b) =>
    a.targets === b.targets &&
    a.settings.length === b.settings.length &&
    a.settings.every((setting, i) => setting === b.settings[i]) &&
    a.label === b.label &&
    a.shortLabel === b.shortLabel &&
    a.onEdit === b.onEdit &&
    a.extra === b.extra &&
    a.action?.choice === b.action?.choice,
);

function Field({ targets, settings, label, shortLabel, onEdit, extra, action }: Props) {
  const id = useId();
  const [setting] = settings;
  const items = targets.map(({ item }) => item);
  const several = items.length > 1;
  const edit = useSettingEdit(targets, settings, onEdit);
  if (setting.control === 'action') {
    const buttons = items.filter((item) => item.kind === 'ButtonItem');
    return action === undefined ? null : (
      <ActionField items={buttons} id={id} edit={edit} {...action} />
    );
  }
  if (setting.control === 'gradient') {
    const brushes = items.map((item) =>
      item.kind === 'GradientItem' ? item.props.Color : undefined,
    );
    return (
      <FieldRow
        untouched={brushes.every((brush) => brush === undefined)}
        label={<Text size="xs">{shortLabel}</Text>}
        note={null}
        control={null}
        extra={extra}
        reset={null}
      >
        <GradientField
          brushes={brushes}
          onStart={edit.start}
          onChange={(update) => {
            edit.change((current) => withBrush(current, update));
          }}
          onCancel={edit.restore}
        />
      </FieldRow>
    );
  }
  const shown = fieldValue(items, settings);
  const once = (value: SettingValue, prepare?: Edit) => {
    edit.start();
    edit.write(value, prepare);
  };

  const note =
    shown.unreadable === null
      ? null
      : several
        ? `${String(shown.unreadableItems)} of ${String(items.length)} items ${shown.unreadableItems === 1 ? 'has' : 'have'} a value that cannot be used.`
        : `The file has ${shown.unreadable}, which cannot be used.`;
  const control = (
    <Control
      items={items}
      holder={targets[0].location.fileName}
      id={id}
      label={label}
      setting={setting}
      shown={shown}
      edit={edit}
      onChoose={once}
    />
  );
  const reset = (
    <ResetButton
      name={label.toLowerCase()}
      onReset={shown.resettable && setting.control !== 'image' ? edit.reset : null}
    />
  );
  if (setting.section === 'typography') {
    return (
      <Box data-untouched={shown.untouched || undefined}>
        <Group gap={2} wrap="nowrap" align="flex-start">
          <Box style={{ flex: 1, minWidth: 0 }} title={shown.mixed ? 'Mixed' : label}>
            {control}
          </Box>
          <Group wrap="nowrap" gap={2} mt={4}>
            {reset}
            {extra}
          </Group>
        </Group>
        {note !== null && (
          <Text size="xs" c="dimmed">
            {note}
          </Text>
        )}
      </Box>
    );
  }
  return (
    <FieldRow
      untouched={shown.untouched}
      label={
        setting.control === 'number' ? (
          <DragLabel
            htmlFor={id}
            draggable={several ? shown.hasNumber : typeof shown.value === 'number'}
            step={setting.step ?? 1}
            onStart={edit.start}
            onDrag={(by) => {
              edit.add(by, 'start');
            }}
          >
            {shortLabel}
          </DragLabel>
        ) : (
          <Text component="label" htmlFor={id} size="xs">
            {shortLabel}
          </Text>
        )
      }
      note={note}
      control={control}
      extra={extra}
      reset={reset}
    />
  );
}

function Control({
  items,
  holder,
  id,
  label,
  setting,
  shown,
  edit,
  onChoose,
}: {
  items: readonly Item[];
  /** The file the items are in. */
  holder: string;
  id: string;
  label: string;
  setting: Setting;
  shown: FieldValue;
  edit: SettingEdit;
  /** A change that is a step of its own. */
  onChoose: (value: SettingValue, prepare?: Edit) => void;
}) {
  const { value, untouched } = shown;
  const widgets = useContext(WidgetFilesContext);
  const several = items.length > 1;
  const missing = shown.mixed ? 'Mixed' : 'Not set';
  const greyed = untouched ? { color: 'var(--mantine-color-dimmed)' } : {};
  const field = {
    id,
    label,
    text: value === null ? '' : String(value),
    onStart: edit.start,
    onAccept: edit.write,
    onCancel: edit.restore,
  };
  switch (setting.control) {
    case 'number':
      return (
        <NumberSettingField
          id={id}
          label={label}
          setting={setting}
          shown={shown}
          several={several}
          edit={edit}
          input={{ placeholder: missing, styles: { input: greyed } }}
        />
      );
    case 'text': {
      // What SimHub writes for none shows as an empty field, and an emptied field writes it.
      const { blank } = setting;
      return (
        <DraftField
          {...field}
          text={field.text === blank ? '' : field.text}
          refusal=""
          parse={(typed) => (typed === '' && blank !== undefined ? blank : typed)}
          input={{ placeholder: missing, styles: { input: greyed } }}
        />
      );
    }
    case 'colour':
      return (
        <ColourField
          {...field}
          pickFrom={String(shown.first ?? '')}
          input={{ placeholder: missing, styles: { input: greyed } }}
        />
      );
    case 'switch':
      return (
        <Switch
          id={id}
          size="xs"
          // A switch has no state of its own for it.
          aria-label={shown.mixed ? `${label}, mixed` : label}
          label={value === null ? missing : value === true ? 'Yes' : 'No'}
          styles={{ label: greyed }}
          opacity={untouched ? 0.6 : 1}
          checked={value === true}
          onChange={(event) => {
            onChoose(event.currentTarget.checked);
          }}
        />
      );
    case 'lines':
      return (
        <MultilineField
          {...field}
          onAccept={(typed) => {
            edit.writeEach((own) => withLineEndingsOf(typed, String(own ?? '')));
          }}
          input={{ placeholder: missing, styles: { input: greyed } }}
        />
      );
    case 'font':
      return (
        <FontField
          {...field}
          subject={shown.mixed ? null : several ? 'These texts have' : 'This text has'}
          input={{ placeholder: missing, styles: { input: greyed } }}
        />
      );
    case 'image':
      return (
        <ImageField
          id={id}
          label={label}
          fileName={holder}
          text={field.text}
          placeholder={missing}
          onChoose={(name, prepare) => {
            if (name === null) edit.clear();
            else onChoose(name, prepare);
          }}
        />
      );
    case 'action':
    case 'gradient':
      return null;
    case 'widgetFile':
      return (
        <WidgetFileField
          id={id}
          label={label}
          value={value}
          missing={missing}
          styles={{ input: greyed }}
          holder={holder}
          edit={edit}
        />
      );
    case 'screen': {
      // Shown for several items only when they have the same file.
      const [item] = items;
      const file = item?.kind === 'WidgetItem' ? item.props.FileName : undefined;
      return (
        <ScreenField
          id={id}
          label={label}
          value={value}
          missing={missing}
          styles={{ input: greyed }}
          onChoose={onChoose}
          screens={widgetFileNamed(widgets, file)?.dashboard.Screens ?? null}
        />
      );
    }
    case 'choice':
    case 'weight': {
      if (setting.control === 'choice' && setting.section === 'typography') {
        return <TypographyChoice setting={setting} shown={shown} onChoose={onChoose} />;
      }
      const choice = {
        id,
        label,
        options: setting.options,
        value,
        missing,
        styles: { input: greyed },
        onChoose,
      };
      return setting.control === 'choice' ? (
        <ChoiceField {...choice} />
      ) : (
        <WeightField {...choice} items={items} />
      );
    }
  }
}
