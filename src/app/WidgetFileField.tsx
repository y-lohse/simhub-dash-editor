import { Text } from '@mantine/core';
import { useContext } from 'react';
import { widgetCycle, widgetFileNamed, withWidgetFile } from '../model/widget-files';
import { ChoiceField, type ChoiceProps } from './ChoiceField';
import { WidgetFilesContext } from './widget-context';
import type { SettingEdit } from './use-setting-edit';

/**
 * The dashboard's widget files. One that would make `holder`, the item's file, contain itself cannot
 * be chosen, with the reason under the list; neither is a file the dashboard lacks left unsaid.
 */
export function WidgetFileField({
  holder,
  edit,
  ...choice
}: Omit<ChoiceProps, 'options' | 'onChoose'> & { holder: string; edit: SettingEdit }) {
  const widgets = useContext(WidgetFilesContext);
  const name = typeof choice.value === 'string' ? choice.value : undefined;
  const shown = widgetFileNamed(widgets, name);
  const files = widgets.map(({ fileName }) => ({
    fileName,
    cycle: widgetCycle(widgets, holder, fileName),
  }));
  return (
    <>
      <ChoiceField
        {...choice}
        // The file's spelling of the name may differ in case.
        value={shown?.fileName ?? choice.value}
        options={
          files.length === 0
            ? [{ value: '', label: 'This dashboard has no widget files', disabled: true }]
            : files.map(({ fileName, cycle }) => ({
                value: fileName,
                label: fileName,
                disabled: cycle !== null,
              }))
        }
        onChoose={(chosen) => {
          edit.start();
          edit.change((item) =>
            item.kind === 'WidgetItem'
              ? withWidgetFile(item, holder, String(chosen), widgets)
              : item,
          );
        }}
      />
      {name !== undefined && shown === undefined && (
        <Text size="xs" c="yellow" style={{ overflowWrap: 'anywhere' }}>
          This dashboard has no widget file {name}.
        </Text>
      )}
      {files.map(
        ({ fileName, cycle }) =>
          cycle !== null && (
            <Text key={fileName} size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
              {cycleReason(fileName, holder, cycle)}
            </Text>
          ),
      )}
    </>
  );
}

function cycleReason(fileName: string, holder: string, cycle: readonly string[]): string {
  if (cycle.length === 1) return `${fileName} cannot be chosen: it would contain itself.`;
  const between = cycle.slice(1, -1);
  const through = between.length === 0 ? '' : `, through ${between.join(', ')}`;
  return `${fileName} cannot be chosen: it already contains ${holder}${through}.`;
}
