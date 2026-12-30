import { Box } from '@mantine/core';
import { memo } from 'react';
import type { useVariables } from './use-variables';
import { VariableList } from './VariableList';
import { VariableSettingsPanel } from './VariableSettingsPanel';

interface Props extends Pick<
  ReturnType<typeof useVariables>,
  'fileName' | 'rows' | 'selected' | 'actions'
> {
  widget: boolean;
}

export const VariablesTab = memo(function VariablesTab({
  fileName,
  rows,
  selected,
  actions,
  widget,
}: Props) {
  return (
    <Box h="100%" style={{ display: 'flex', flexDirection: 'column' }}>
      <VariableList
        fileName={fileName}
        rows={rows}
        selected={selected?.identity ?? null}
        onAdd={actions.add}
        onSelect={actions.select}
        onRename={actions.startRename}
        onDelete={actions.remove}
        onMove={actions.move}
      />
      {selected !== null && (
        <Box
          p="xs"
          style={{
            flexShrink: 0,
            maxHeight: '75%',
            overflow: 'auto',
            borderTop: '1px solid var(--mantine-color-default-border)',
          }}
        >
          <VariableSettingsPanel selected={selected} widget={widget} actions={actions} />
        </Box>
      )}
    </Box>
  );
});
