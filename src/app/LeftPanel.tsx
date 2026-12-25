import { Box, Tabs } from '@mantine/core';
import { useState, type ReactNode } from 'react';
import { SidePanel } from './SidePanel';

interface Props {
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  /** The Variables tab's content, rendered only while the tab is shown. */
  variables: ReactNode;
  /** The Images & fonts tab's content, rendered only while the tab is shown. */
  images: ReactNode;
  /** The Items tab's content: the screens and the shown screen's items. */
  children: ReactNode;
}

/** The panel left of the canvas, with its tabs. */
export function LeftPanel({ collapsed, onCollapsedChange, variables, images, children }: Props) {
  const [tab, setTab] = useState<string | null>('items');
  return (
    <SidePanel
      side="left"
      label="Screens and items"
      defaultWidth={260}
      minWidth={200}
      maxWidth={600}
      collapsed={collapsed}
      onCollapsedChange={onCollapsedChange}
    >
      <Tabs
        value={tab}
        onChange={setTab}
        style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
      >
        {/* Small, so that the three fit on one line at the panel's usual width. */}
        <Tabs.List style={{ flexShrink: 0 }}>
          <Tabs.Tab value="items" px={8} fz="xs">
            Items
          </Tabs.Tab>
          <Tabs.Tab value="variables" px={8} fz="xs">
            Variables
          </Tabs.Tab>
          <Tabs.Tab value="images" px={8} fz="xs">
            Images &amp; fonts
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="items" style={{ flex: 1, minHeight: 0 }}>
          <Box style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>{children}</Box>
        </Tabs.Panel>
        <Tabs.Panel value="variables" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          {tab === 'variables' && variables}
        </Tabs.Panel>
        <Tabs.Panel value="images" style={{ flex: 1, minHeight: 0 }}>
          {tab === 'images' && images}
        </Tabs.Panel>
      </Tabs>
    </SidePanel>
  );
}
