import { ActionIcon, Divider, Group, Paper, Tooltip } from '@mantine/core';
import type { ReactNode } from 'react';
import { NEW_ITEMS, type NewItemKind } from '../model/new-items';
import { CONTAINER_DESCRIPTIONS } from './grouping';
import { shortcutLabel } from './item-shortcuts';
import { platformOf } from './use-history-keys';
import { TOOL_KEYS } from './use-tool';

const ICONS: Record<NewItemKind, ReactNode> = {
  TextItem: <path d="M3 4V3h10v1M8 3v10M6 13h4" />,
  RectangleItem: <rect x="2" y="4" width="12" height="8" />,
  EllipseItem: <circle cx="8" cy="8" r="6" />,
  ImageItem: (
    <>
      <rect x="2" y="3" width="12" height="10" />
      <path d="M3 12l4-4 3 3 2-2 2 2" />
      <circle cx="10.5" cy="6" r="1" />
    </>
  ),
  GradientItem: (
    <>
      <rect x="2" y="3" width="12" height="10" />
      <path d="M5 3v10M7 3v10M8 3v10" />
    </>
  ),
  LinearGaugeItem: (
    <>
      <rect x="2" y="5.5" width="12" height="5" />
      <path d="M2.5 8H9" strokeWidth="4" />
    </>
  ),
  ArcGaugeItem: (
    <>
      <path d="M4 12.5a6 6 0 1 1 8 0" />
      <path d="M4 12.5A6 6 0 0 1 8 2" strokeWidth="3" />
    </>
  ),
  ButtonItem: (
    <>
      <rect x="2" y="4" width="12" height="8" rx="3" />
      <path d="M6 8h4" />
    </>
  ),
  WidgetItem: (
    <>
      <path d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2z" />
      <path d="M11.5 9v5M9 11.5h5" />
    </>
  ),
};

const CONTAINERS = [
  {
    action: 'group',
    label: 'Group',
    icon: (
      <>
        <rect x="2" y="2" width="12" height="12" />
        <rect x="5" y="5" width="6" height="6" fill="currentColor" stroke="none" />
      </>
    ),
  },
  {
    action: 'layer',
    label: 'Layer',
    icon: <path d="M5 5h9v9H5zM5 11H2V2h9v3" />,
  },
] as const;

function ToolIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
    >
      {children}
    </svg>
  );
}

export function AddBar({
  picked,
  onPick,
  onWrap,
}: {
  onWrap: (action: 'group' | 'layer') => void;
  picked: NewItemKind | null;
  onPick: (kind: NewItemKind | null) => void;
}) {
  const platform = platformOf(navigator.userAgent);

  function tool(kind: NewItemKind) {
    const { label } = NEW_ITEMS[kind];
    const key = TOOL_KEYS[kind];
    const pressed = picked === kind;
    return (
      <Tooltip key={kind} label={key === undefined ? label : `${label} (${key})`}>
        <ActionIcon
          size="md"
          variant={pressed ? 'filled' : 'subtle'}
          color={pressed ? 'blue' : 'gray'}
          aria-label={label}
          aria-pressed={pressed}
          aria-keyshortcuts={key}
          onClick={() => {
            onPick(pressed ? null : kind);
          }}
        >
          <ToolIcon>{ICONS[kind]}</ToolIcon>
        </ActionIcon>
      </Tooltip>
    );
  }

  return (
    <Paper
      role="group"
      aria-label="Add an item"
      withBorder
      shadow="md"
      radius="md"
      p={4}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 2,
        alignSelf: 'center',
        pointerEvents: 'auto',
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {tool('TextItem')}
      {tool('RectangleItem')}
      {tool('EllipseItem')}
      {tool('ImageItem')}
      {tool('GradientItem')}
      {tool('LinearGaugeItem')}
      {tool('ArcGaugeItem')}
      <Group gap={2} wrap="nowrap">
        {tool('ButtonItem')}
        <Divider orientation="vertical" mx={2} my={4} />
        {tool('WidgetItem')}
      </Group>
      {CONTAINERS.map(({ action, label, icon }) => (
        <Tooltip
          key={action}
          label={`${label} (${shortcutLabel(action, platform)}) — ${CONTAINER_DESCRIPTIONS[action]}`}
          multiline
          w={230}
          events={{ hover: true, focus: true, touch: false }}
        >
          <ActionIcon
            size="md"
            variant="subtle"
            color="gray"
            aria-label={label}
            onClick={() => {
              onWrap(action);
            }}
          >
            <ToolIcon>{icon}</ToolIcon>
          </ActionIcon>
        </Tooltip>
      ))}
    </Paper>
  );
}
