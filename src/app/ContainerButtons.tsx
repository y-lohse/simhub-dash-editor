import { Button, Group, Tooltip } from '@mantine/core';
import { CONTAINER_DESCRIPTIONS } from './grouping';
import { shortcutLabel } from './item-shortcuts';
import { platformOf } from './use-history-keys';

const BUTTONS = [
  {
    action: 'group',
    label: 'Group',
    icon: '▣',
  },
  {
    action: 'layer',
    label: 'Layer',
    icon: '❏',
  },
] as const;

/** Above the item list: wraps the selected items in a group or a layer, or adds an empty one. */
export function ContainerButtons({ onWrap }: { onWrap: (action: 'group' | 'layer') => void }) {
  const platform = platformOf(navigator.userAgent);
  return (
    <Group gap="xs" mx="xs" mb="xs" style={{ flexShrink: 0 }}>
      {BUTTONS.map(({ action, label, icon }) => (
        <Tooltip
          key={action}
          label={`${CONTAINER_DESCRIPTIONS[action]} (${shortcutLabel(action, platform)})`}
          multiline
          w={230}
          events={{ hover: true, focus: true, touch: false }}
        >
          <Button
            size="compact-sm"
            variant="default"
            leftSection={<span aria-hidden>{icon}</span>}
            onClick={() => {
              onWrap(action);
            }}
          >
            {label}
          </Button>
        </Tooltip>
      ))}
    </Group>
  );
}
