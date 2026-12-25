// The Properties tab's screen settings, and the way between them and the dashboard's.
import type { DashboardPackage } from '../model/dashboard';
import { fileIdentity } from '../model/file-identity';
import { screenIdentity } from '../model/screen-identity';
import { screenLabel } from './ScreenList';
import { ScreenSettingsPanel, SettingsSwitch } from './ScreenSettingsPanel';
import type { ScreenRef } from './shown-screen';
import type { useScreenSettings } from './use-screen-settings';

interface Props {
  dashboardPackage: DashboardPackage;
  settings: ReturnType<typeof useScreenSettings>;
  /** The screen on the canvas. */
  shown: ScreenRef;
  /** Whether nothing is selected, so that the dashboard's settings follow. */
  nothingSelected: boolean;
  /** Whether roles and screen formulas have an effect, by file name. */
  rolesApply: ReadonlySet<string>;
  /** Whether the canvas shows a widget whose item ignores roles and screen formulas. */
  rolesIgnoredHere: boolean;
}

export function ScreenSettingsSection({
  dashboardPackage,
  settings,
  shown,
  nothingSelected,
  rolesApply,
  rolesIgnoredHere,
}: Props) {
  const { main, widgets } = dashboardPackage;
  const shownScreens = [main, ...widgets].find((file) => file.fileName === shown.fileName)
    ?.dashboard.Screens;
  const shownScreen = shownScreens?.[shown.screenIndex];
  const { inspected } = settings;
  if (inspected === null) {
    return nothingSelected && shownScreen !== undefined ? (
      <SettingsSwitch
        label={`Settings of screen ${screenLabel(shownScreen.Name, shown.screenIndex)}`}
        onClick={() => {
          settings.open(shown);
        }}
      />
    ) : null;
  }
  const { file, identity } = inspected;
  const elsewhere =
    shownScreen !== undefined &&
    (file.fileName !== shown.fileName ||
      screenIdentity(shownScreen, shown.screenIndex) !== identity);
  return (
    <>
      <SettingsSwitch
        label={shown.fileName === main.fileName ? 'Dashboard settings' : 'Widget settings'}
        onClick={settings.close}
      />
      <ScreenSettingsPanel
        // What was typed for one screen is not kept for another.
        key={`${fileIdentity(file)}/${identity}`}
        inspected={inspected}
        isMain={file === main}
        roles={rolesApply.has(file.fileName)}
        ignoredHere={rolesIgnoredHere && file.fileName === shown.fileName}
        onCanvas={elsewhere ? screenLabel(shownScreen.Name, shown.screenIndex) : null}
        actions={settings.actions}
      />
    </>
  );
}
