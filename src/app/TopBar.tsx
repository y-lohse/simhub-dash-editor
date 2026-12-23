import { Button, Group, Menu, Title } from '@mantine/core';
import { useEffect, useState } from 'react';
import type { GameState } from '../live/screen-choice';
import { GameStateControl } from './GameStateControl';

interface Props {
  title: string;
  onOpenFile: () => void;
  onOpenFolder: () => void;
  gameState: GameState;
  onGameStateChange: (gameState: GameState) => void;
  auto: boolean;
  onAutoChange: (auto: boolean) => void;
  preview: boolean;
  onPreviewChange: (preview: boolean) => void;
  onExport: () => void;
}

export function TopBar({
  title,
  onOpenFile,
  onOpenFolder,
  gameState,
  onGameStateChange,
  auto,
  onAutoChange,
  preview,
  onPreviewChange,
  onExport,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!preview || menuOpen) return;
    const leave = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isField(event.target)) onPreviewChange(false);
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
      </Group>
      <Group wrap="nowrap" gap="sm" style={{ flexShrink: 0 }}>
        <GameStateControl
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

/** Whether `target` is somewhere text is typed or picked, which keeps Escape for itself. */
function isField(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return !['checkbox', 'radio'].includes(target.type);
  return (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}
