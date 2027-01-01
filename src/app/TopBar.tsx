import { Button, Group, Menu, Title } from '@mantine/core';
import { FileSaveStatus, type OpenFile } from './FileSaveStatus';
import { ModeControl, type CanvasMode } from './ModeControl';
import type { SaveStatus as Status } from './saver';
import { SaveStatus } from './SaveStatus';

interface Props {
  title: string;
  onNew: () => void;
  onOpenFile: () => void;
  onOpenFolder: () => void;
  mode: CanvasMode;
  onModeChange: (mode: CanvasMode) => void;
  onExport: () => void;
  saveStatus: Status;
  /** Null when the browser only keeps the dashboard. */
  file: OpenFile | null;
}

export function TopBar({
  title,
  onNew,
  onOpenFile,
  onOpenFolder,
  mode,
  onModeChange,
  onExport,
  saveStatus,
  file,
}: Props) {
  return (
    <Group
      component="header"
      wrap="nowrap"
      justify="space-between"
      gap="md"
      px="sm"
      h={48}
      style={{ flexShrink: 0, borderBottom: '1px solid var(--mantine-color-default-border)' }}
    >
      <Group wrap="nowrap" gap="sm" miw={0}>
        <Title
          order={1}
          fz="md"
          lineClamp={1}
          title={file === null ? title : `${title}\n${file.name}`}
        >
          {title}
        </Title>
        <Menu position="bottom-start">
          <Menu.Target>
            <Button size="xs" variant="subtle" color="gray">
              File
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item onClick={onNew}>New dashboard…</Menu.Item>
            <Menu.Item onClick={onOpenFile}>Open .simhubdash…</Menu.Item>
            <Menu.Item onClick={onOpenFolder}>Open folder…</Menu.Item>
            <Menu.Divider />
            <Menu.Item onClick={onExport}>Export .simhubdash…</Menu.Item>
          </Menu.Dropdown>
        </Menu>
        {file !== null && <FileSaveStatus file={file} />}
        <SaveStatus status={saveStatus} />
      </Group>
      <Group wrap="nowrap" gap="sm" style={{ flexShrink: 0 }}>
        <ModeControl mode={mode} onModeChange={onModeChange} />
        {file === null && (
          <Button size="xs" onClick={onExport}>
            Export to SimHub
          </Button>
        )}
      </Group>
    </Group>
  );
}
