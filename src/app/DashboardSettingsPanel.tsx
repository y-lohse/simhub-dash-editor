import { Stack, Text, Title } from '@mantine/core';
import { memo, useId, type ReactNode } from 'react';
import { formatColor, parseColor } from '../model/color';
import type { DashboardFile } from '../model/dashboard';
import { dashboardSetting } from '../model/dashboard-settings';
import {
  DASHBOARD_SIZE_RULE,
  dashboardNameProblem,
  parseDashboardSize,
} from '../model/new-dashboard';
import { ColourPickerButton } from './ColourPickerButton';
import { DraftField } from './DraftField';
import { MultilineField } from './MultilineField';
import { FieldRow } from './SettingField';
import { useDashboardEdit } from './use-dashboard-edit';
import type { OnEdit } from './use-setting-edit';

interface Props {
  file: DashboardFile;
  /** A widget file, shown while one of its screens is. */
  widget: boolean;
  /** Whether the shown screen paints over the dashboard's background colour. */
  covered: boolean;
  onEdit: OnEdit;
}

/** The settings of a whole dashboard file, shown with nothing selected. */
export const DashboardSettingsPanel = memo(Panel);

function Panel({ file, widget, covered, onEdit }: Props) {
  const { fileName } = file;
  const name = useDashboardEdit(fileName, 'Title', onEdit);
  const author = useDashboardEdit(fileName, 'Author', onEdit);
  const description = useDashboardEdit(fileName, 'Description', onEdit);
  const width = useDashboardEdit(fileName, 'Width', onEdit);
  const height = useDashboardEdit(fileName, 'Height', onEdit);
  const background = useDashboardEdit(fileName, 'BackgroundColor', onEdit);
  const colour = dashboardSetting(file, 'BackgroundColor');

  const size = (label: 'Width' | 'Height', edit: typeof width) => (
    <Row label={label}>
      {(id) => (
        <DraftField
          id={id}
          label={label}
          text={String(dashboardSetting(file, label) ?? '')}
          refusal={DASHBOARD_SIZE_RULE}
          parse={(typed) => parseDashboardSize(typed) ?? undefined}
          onStart={edit.start}
          onAccept={(value) => {
            edit.write(Number(value));
          }}
          onCancel={edit.restore}
          input={{ placeholder: 'Not set' }}
        />
      )}
    </Row>
  );

  return (
    <Stack gap={6} aria-label="Dashboard settings" component="section">
      <div>
        <Title order={2} fz="md">
          {widget ? 'Widget' : 'Dashboard'}
        </Title>
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {fileName}
        </Text>
      </div>
      <Row label="Name">
        {(id) => (
          <DraftField
            id={id}
            label="Name"
            text={dashboardSetting(file, 'Title')}
            refusal={(typed) => dashboardNameProblem(typed) ?? ''}
            parse={(typed) => (dashboardNameProblem(typed) === null ? typed : undefined)}
            onStart={name.start}
            onAccept={(value) => {
              name.write(String(value));
            }}
            onCancel={name.restore}
            input={{ placeholder: 'Not set' }}
          />
        )}
      </Row>
      <Row label="Author">
        {(id) => (
          <DraftField
            id={id}
            label="Author"
            text={dashboardSetting(file, 'Author')}
            refusal=""
            parse={(typed) => typed}
            onStart={author.start}
            onAccept={(value) => {
              author.write(String(value));
            }}
            onCancel={author.restore}
            input={{ placeholder: 'Not set' }}
          />
        )}
      </Row>
      <Row label="Description">
        {(id) => (
          <MultilineField
            id={id}
            label="Description"
            text={dashboardSetting(file, 'Description')}
            onStart={description.start}
            onAccept={description.write}
            onCancel={description.restore}
            input={{ placeholder: 'Not set' }}
          />
        )}
      </Row>
      {size('Width', width)}
      {size('Height', height)}
      <Row
        label="Background"
        note={covered ? 'The shown screen has its own background, drawn over this one.' : null}
      >
        {(id) => (
          <DraftField
            id={id}
            label="Background"
            text={colour}
            refusal="Use #AARRGGBB, transparency first"
            parse={(typed) => {
              const color = parseColor(typed.trim());
              return color === null ? undefined : formatColor(color);
            }}
            onStart={background.start}
            onAccept={(value) => {
              background.write(String(value));
            }}
            onCancel={background.restore}
            input={{
              placeholder: 'Not set',
              leftSectionPointerEvents: 'all',
              leftSection: (
                <ColourPickerButton
                  label="Background"
                  color={colour}
                  onStart={background.start}
                  onPick={background.write}
                  onCancel={background.restore}
                />
              ),
            }}
          />
        )}
      </Row>
    </Stack>
  );
}

function Row({
  label,
  note = null,
  children,
}: {
  label: string;
  note?: string | null;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <FieldRow
      untouched={false}
      label={
        <Text component="label" htmlFor={id} size="xs">
          {label}
        </Text>
      }
      control={children(id)}
      note={note}
      extra={null}
      reset={null}
    />
  );
}
