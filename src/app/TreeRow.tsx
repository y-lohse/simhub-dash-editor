import { Box, type GroupProps } from '@mantine/core';

const arrowWidth = 14;
const iconWidth = 16;
const gap = 6;
export const treeNameOffset = arrowWidth + gap + iconWidth + gap;
export const WIDGET_ICON = '❖';
export const treeRow = { gap, wrap: 'nowrap', py: 2, pr: 6 } satisfies GroupProps;

export function TreeArrow({
  hasChildren,
  expanded,
  onToggle,
}: {
  hasChildren: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <Box
      component="span"
      w={arrowWidth}
      ta="center"
      c="dimmed"
      aria-hidden
      data-testid={hasChildren ? 'toggle' : undefined}
      style={{ flexShrink: 0 }}
      onClick={(event) => {
        if (!hasChildren) return;
        event.stopPropagation();
        onToggle();
      }}
      onDoubleClick={(event) => {
        if (hasChildren) event.stopPropagation();
      }}
    >
      {hasChildren ? (expanded ? '▾' : '▸') : ''}
    </Box>
  );
}

export function TreeIcon({ type, icon }: { type: string; icon: string }) {
  return (
    <Box component="span" w={iconWidth} ta="center" c="dimmed" style={{ flexShrink: 0 }}>
      <span role="img" aria-label={type} title={type}>
        {icon}
      </span>
    </Box>
  );
}
