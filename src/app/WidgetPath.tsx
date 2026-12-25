import { Anchor, Box, Breadcrumbs, Text } from '@mantine/core';
import { useMemo } from 'react';
import { itemAtPath } from '../model/containers';
import type { DashboardPackage } from '../model/dashboard';
import { countWidgetUses } from '../model/widget-uses';
import type { CanvasAbove, ScreenPick } from './opened-widgets';
import { screenLabel } from './ScreenList';

interface Props {
  dashboardPackage: DashboardPackage;
  /** The dashboard's name. */
  title: string;
  pick: ScreenPick;
  /** Whether the dashboard hides the opened copy now. */
  hidden: boolean;
  onBack: (level: number) => void;
}

/**
 * The way to the widget on the canvas, each canvas above a link back to it, which copy it is and how
 * many items change with it.
 */
export function WidgetPath({ dashboardPackage, title, pick, hidden, onBack }: Props) {
  const { above, held } = pick;
  const { fileName } = held;
  const uses = useMemo(
    () => countWidgetUses(dashboardPackage, fileName),
    [dashboardPackage, fileName],
  );
  const from = above.at(-1);
  if (from === undefined) return null;
  const names = [
    title,
    ...above.map((canvas, index) => {
      const file = (above[index + 1] ?? pick).held.fileName;
      return itemName(dashboardPackage, canvas) ?? file;
    }),
  ];
  return (
    <Box
      component="nav"
      aria-label="Opened widget"
      px="sm"
      py={4}
      style={{
        flexShrink: 0,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        columnGap: 16,
        overflowWrap: 'anywhere',
        borderBottom: '1px solid var(--mantine-color-default-border)',
      }}
    >
      <Breadcrumbs separator="›" separatorMargin={6}>
        {names.map((name, level) =>
          level === above.length ? (
            <Text key={level} size="sm" fw={600} aria-current="page">
              {name}
            </Text>
          ) : (
            <Anchor
              key={level}
              component="button"
              type="button"
              size="sm"
              title={`Back to ${name}`}
              onClick={() => {
                onBack(level);
              }}
            >
              {name}
            </Anchor>
          ),
        )}
      </Breadcrumbs>
      <Text size="xs" c="dimmed" role="note">
        {copyNote(dashboardPackage, from, fileName)}
        {hidden && ' The dashboard hides it now.'} {usesNote(uses)}
      </Text>
    </Box>
  );
}

function copyNote(dashboardPackage: DashboardPackage, from: CanvasAbove, fileName: string) {
  if (from.opened === null) return `${fileName} on its own, with the values of its own variables.`;
  const name = itemName(dashboardPackage, from) ?? 'an unnamed widget';
  const screen = canvasScreen(dashboardPackage, from);
  return `${fileName} with the values of “${name}” on ${screenLabel(screen?.Name, from.held.screenIndex)}.`;
}

function usesNote(uses: number): string {
  if (uses === 0) return 'No item uses this widget.';
  if (uses === 1) return 'One item uses this widget.';
  return `${String(uses)} items use this widget: a change shows in all of them.`;
}

/** The `Name` of the widget item opened on the canvas; null when it has none. */
function itemName(dashboardPackage: DashboardPackage, canvas: CanvasAbove): string | null {
  if (canvas.opened === null) return null;
  const items = canvasScreen(dashboardPackage, canvas)?.Items ?? [];
  const item = itemAtPath(items, canvas.opened.path);
  return item?.kind === 'WidgetItem' && item.props.Name !== undefined && item.props.Name !== ''
    ? item.props.Name
    : null;
}

function canvasScreen({ main, widgets }: DashboardPackage, { held }: CanvasAbove) {
  const file = [main, ...widgets].find(({ fileName }) => fileName === held.fileName);
  return file?.dashboard.Screens?.[held.screenIndex];
}
