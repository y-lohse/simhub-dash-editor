// The Properties tab's settings of the dashboard, of a widget or of a screen.
import { Divider } from '@mantine/core';
import { useMemo } from 'react';
import { parseColor } from '../model/color';
import type { DashboardPackage, Screen } from '../model/dashboard';
import { fileIdentity } from '../model/file-identity';
import { screenIdentity } from '../model/screen-identity';
import { DashboardSettingsPanel } from './DashboardSettingsPanel';
import { screenLabel } from './ScreenList';
import { ScreenSettingsPanel } from './ScreenSettingsPanel';
import type { ScreenRef } from './shown-screen';
import type { useScreenSettings } from './use-screen-settings';
import type { OnEdit } from './use-setting-edit';
import type { WidgetActions } from './use-widget-actions';

interface Props {
  dashboardPackage: DashboardPackage;
  settings: ReturnType<typeof useScreenSettings>;
  /** The screen on the canvas. */
  shown: ScreenRef;
  /** Whether roles and screen formulas have an effect, by file name. */
  rolesApply: ReadonlySet<string>;
  /** Whether the canvas shows a widget whose item ignores roles and screen formulas. */
  rolesIgnoredHere: boolean;
  /** Both must be stable between edits, as the live loop renders the app at 60 Hz. */
  widgetNameProblem: WidgetActions['nameProblem'];
  onRenameWidget: WidgetActions['rename'];
  onEdit: OnEdit;
}

export function ScreenSettingsSection({
  dashboardPackage,
  settings,
  shown,
  rolesApply,
  rolesIgnoredHere,
  widgetNameProblem,
  onRenameWidget,
  onEdit,
}: Props) {
  const { main, widgets } = dashboardPackage;
  const { target, inspected, actions } = settings;
  const fileName = target?.file.fileName ?? main.fileName;
  const naming = useMemo(
    () =>
      fileName === main.fileName
        ? null
        : {
            nameProblem: (name: string) => widgetNameProblem(name, fileName),
            onRename: (name: string) => {
              onRenameWidget(fileName, name);
            },
          },
    [main.fileName, fileName, widgetNameProblem, onRenameWidget],
  );
  if (target === null) return null;
  const { file, showsFile } = target;
  const shownFile = [main, ...widgets].find((each) => each.fileName === shown.fileName);
  const shownScreen = shownFile?.dashboard.Screens?.[shown.screenIndex];
  const elsewhere =
    inspected !== null &&
    shownScreen !== undefined &&
    (file !== shownFile || screenIdentity(shownScreen, shown.screenIndex) !== inspected.identity);
  return (
    <>
      {showsFile && (
        <DashboardSettingsPanel
          key={fileIdentity(file)}
          file={file}
          widget={naming}
          covered={hasBackground(file === shownFile ? shownScreen : undefined)}
          onEdit={onEdit}
        />
      )}
      {showsFile && inspected !== null && <Divider my="md" />}
      {inspected !== null && (
        <ScreenSettingsPanel
          // What was typed for one screen is not kept for another.
          key={`${fileIdentity(file)}/${inspected.identity}`}
          inspected={inspected}
          isMain={file === main}
          underWidget={showsFile}
          roles={rolesApply.has(file.fileName)}
          ignoredHere={rolesIgnoredHere && file === shownFile}
          onCanvas={elsewhere ? screenLabel(shownScreen.Name, shown.screenIndex) : null}
          actions={actions}
        />
      )}
    </>
  );
}

const hasBackground = (screen: Screen | undefined) =>
  (parseColor(screen?.BackgroundColor ?? '')?.a ?? 0) > 0 ||
  !['', 'None'].includes(screen?.Background ?? '');
