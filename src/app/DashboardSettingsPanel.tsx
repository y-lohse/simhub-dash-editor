import { Stack, Text, Title } from '@mantine/core';
import { memo, useId, type ReactNode } from 'react';
import type { DashboardFile } from '../model/dashboard';
import { dashboardSetting } from '../model/dashboard-settings';
import { widgetName } from '../model/edit-widgets';
import {
  DASHBOARD_SIZE_RULE,
  dashboardNameProblem,
  MAX_DASHBOARD_SIZE,
  parseDashboardSize,
} from '../model/new-dashboard';
import { ColourField } from './ColourField';
import { DraftField } from './DraftField';
import { MultilineField } from './MultilineField';
import { FieldRow } from './FieldRow';
import { limited } from './setting-step';
import { useDashboardEdit } from './use-dashboard-edit';
import type { OnEdit } from './use-setting-edit';

const nothing = () => undefined;

interface Props {
  file: DashboardFile;
  /** For a widget file, whose name is its file's; null for the dashboard. */
  widget: {
    readonly nameProblem: (name: string) => string | null;
    readonly onRename: (name: string) => void;
  } | null;
  /** Whether the shown screen paints over the dashboard's background colour. */
  covered: boolean;
  onEdit: OnEdit;
}

/** The settings of a whole dashboard file. */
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
  const nameProblem = widget?.nameProblem ?? dashboardNameProblem;
  const kind = widget === null ? 'Dashboard' : 'Widget';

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
          onStep={(steps, typed) => {
            // A size the file does not have has nothing to step from.
            const from = typed ?? dashboardSetting(file, label);
            if (from === null) return;
            edit.write(
              limited(
                { control: 'number', min: 1, max: MAX_DASHBOARD_SIZE, integer: true },
                Number(from) + steps,
              ),
            );
          }}
          input={{ placeholder: 'Not set' }}
        />
      )}
    </Row>
  );

  return (
    <Stack gap={6} aria-label={`${kind} settings`} component="section">
      <div>
        <Title order={2} fz="md" style={{ overflowWrap: 'anywhere' }}>
          {widgetName(fileName)}
        </Title>
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {kind} · {fileName}
        </Text>
      </div>
      <Row label="Name">
        {(id) => (
          <DraftField
            id={id}
            label="Name"
            text={widget === null ? dashboardSetting(file, 'Title') : widgetName(fileName)}
            refusal={(typed) => nameProblem(typed) ?? ''}
            parse={(typed) => (nameProblem(typed) === null ? typed : undefined)}
            onStart={name.start}
            onAccept={(value) => {
              if (widget === null) name.write(String(value));
              else widget.onRename(String(value));
            }}
            // Renaming a widget is a step of its own, for undo.
            onCancel={widget === null ? name.restore : nothing}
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
          <ColourField
            id={id}
            label="Background"
            text={colour}
            onStart={background.start}
            onAccept={background.write}
            onCancel={background.restore}
            input={{ placeholder: 'Not set' }}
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
