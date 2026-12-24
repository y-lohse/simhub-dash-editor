import { ActionIcon, Paper, Tooltip } from '@mantine/core';
import type { ReactNode } from 'react';
import { NEW_ITEMS, type NewItemKind } from '../model/new-items';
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

const kinds = Object.keys(ICONS).filter((kind): kind is NewItemKind => kind in NEW_ITEMS);

/** The floating bar of the types of item to add; pressing the picked one goes back to selecting. */
export function AddBar({
  picked,
  onPick,
}: {
  picked: NewItemKind | null;
  onPick: (kind: NewItemKind | null) => void;
}) {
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
      {kinds.map((kind) => {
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
              <svg
                aria-hidden
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.3"
              >
                {ICONS[kind]}
              </svg>
            </ActionIcon>
          </Tooltip>
        );
      })}
    </Paper>
  );
}
