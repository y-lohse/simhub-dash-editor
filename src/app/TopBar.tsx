import { Button, Group, Menu, Title } from '@mantine/core';
import { useEffect, useState } from 'react';
import type { GameState } from '../live/screen-choice';
import { GameStateControl } from './GameStateControl';
import { ModeControl, type CanvasMode } from './ModeControl';
import type { SaveStatus as Status } from './saver';
import { SaveStatus } from './SaveStatus';
import { isTextField } from './text-field';

interface Props {
  title: string;
  onOpenFile: () => void;
  onOpenFolder: () => void;
  mode: CanvasMode;
  onModeChange: (mode: CanvasMode) => void;
  gameState: GameState;
  onGameStateChange: (gameState: GameState) => void;
  auto: boolean;
  onAutoChange: (auto: boolean) => void;
  preview: boolean;
  onPreviewChange: (preview: boolean) => void;
  onExport: () => void;
  saveStatus: Status;
}

export function TopBar({
  title,
  onOpenFile,
  onOpenFolder,
  mode,
  onModeChange,
  gameState,
  onGameStateChange,
  auto,
  onAutoChange,
  preview,
  onPreviewChange,
  onExport,
  saveStatus,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!preview || menuOpen) return;
    const leave = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isTextField(event.target)) return;
      // The editor is back before the key has passed: it must not clear the selection too.
      event.preventDefault();
      onPreviewChange(false);
    };
    // Capture: an open menu or field is judged before it reacts to the key itself.
    window.addEventListener('keydown', leave, true);
    return () => {
      window.removeEventListener('keydown', leave, true);
    };
  }, [preview, menuOpen, onPreviewChange]);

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
        <Title order={1} fz="md" lineClamp={1} title={title}>
          {title}
        </Title>
        <Menu opened={menuOpen} onChange={setMenuOpen} position="bottom-start">
          <Menu.Target>
            <Button size="xs" variant="subtle" color="gray">
              File
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item onClick={onOpenFile}>Open .simhubdash…</Menu.Item>
            <Menu.Item onClick={onOpenFolder}>Open folder…</Menu.Item>
          </Menu.Dropdown>
        </Menu>
        <SaveStatus status={saveStatus} />
      </Group>
      <Group wrap="nowrap" gap="sm" style={{ flexShrink: 0 }}>
        <ModeControl mode={mode} onModeChange={onModeChange} preview={preview} />
        <GameStateControl
          disabled={mode === 'static' && !preview}
          gameState={gameState}
          onGameStateChange={onGameStateChange}
          auto={auto}
          onAutoChange={onAutoChange}
        />
        <Button
          size="xs"
          variant={preview ? 'filled' : 'default'}
          aria-pressed={preview}
          onClick={() => {
            onPreviewChange(!preview);
          }}
        >
          Preview
        </Button>
        <Button size="xs" onClick={onExport}>
          Export to SimHub
        </Button>
      </Group>
    </Group>
  );
}
