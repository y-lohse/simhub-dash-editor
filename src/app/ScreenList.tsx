import { Badge, Box, Group, Text, UnstyledButton } from '@mantine/core';
import type { DashboardFile } from '../model/dashboard';
import type { ScreenRef } from './shown-screen';

interface Props {
  file: DashboardFile;
  isMain: boolean;
  /** The screen on the canvas. */
  shown: ScreenRef;
  /** The main file's screen the automatic choice picks; null for a widget file or none. */
  autoScreenIndex: number | null;
  onSelect: (screen: ScreenRef) => void;
}

/** A file's screens, each a button that shows it. */
export function ScreenList({ file, isMain, shown, autoScreenIndex, onSelect }: Props) {
  const screens = file.dashboard.Screens ?? [];
  return (
    <>
      <Text component="h3" size="xs" c="dimmed" mt={6} mb={0} truncate>
        {file.fileName} {isMain ? '(main)' : '(widget)'}
      </Text>
      {screens.length === 0 ? (
        <Text size="sm">No screens.</Text>
      ) : (
        <Box component="ul" m={0} p={0} aria-label={`Screens of ${file.fileName}`}>
          {screens.map((screen, screenIndex) => {
            const isShown = shown.fileName === file.fileName && shown.screenIndex === screenIndex;
            return (
              <Group
                component="li"
                key={screenIndex}
                wrap="nowrap"
                gap="xs"
                px={6}
                bg={isShown ? 'var(--mantine-primary-color-light)' : undefined}
                style={{ listStyle: 'none', borderRadius: 4 }}
              >
                <UnstyledButton
                  fz="sm"
                  py={2}
                  aria-pressed={isShown}
                  style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}
                  onClick={() => {
                    onSelect({ fileName: file.fileName, screenIndex });
                  }}
                >
                  {screenLabel(screen.Name, screenIndex)}
                </UnstyledButton>
                {autoScreenIndex === screenIndex && (
                  <Badge size="xs" variant="light" title="The screen Auto screen choice shows">
                    Auto
                  </Badge>
                )}
              </Group>
            );
          })}
        </Box>
      )}
    </>
  );
}

export function screenLabel(name: string | undefined, index: number): string {
  return name === undefined || name === '' ? `Screen ${String(index + 1)}` : name;
}
