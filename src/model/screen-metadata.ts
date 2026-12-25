// The metadata SimHub works out from the screens: docs/format/simhub-item-model.md, "Changing the
// screens".
import type { DashboardFile, DashboardMetadata, Screen } from './dashboard';

/** `file` with what its metadata says about its screens brought up to date. No key is added. */
export function withScreenMetadata(file: DashboardFile): DashboardFile {
  const screens = file.dashboard.Screens ?? [];
  const { Metadata } = file.dashboard;
  return {
    ...file,
    dashboard:
      Metadata === undefined
        ? file.dashboard
        : { ...file.dashboard, Metadata: updated(Metadata, screens) },
    metadata: file.metadata === null ? null : updated(file.metadata, screens),
  };
}

/** The screen that the dashboard's own picture shows. */
export function mainPreviewIndex(screens: readonly Screen[]): number {
  return having(screens, 'InGameScreen')[0] ?? having(screens, 'IdleScreen')[0] ?? 0;
}

function having(
  screens: readonly Screen[],
  role: 'InGameScreen' | 'IdleScreen' | 'PitScreen',
): number[] {
  return screens.flatMap((screen, index) => (screen[role] === true ? [index] : []));
}

function updated(metadata: DashboardMetadata, screens: readonly Screen[]): DashboardMetadata {
  const values = {
    ScreenCount: screens.length,
    InGameScreensIndexs: having(screens, 'InGameScreen'),
    IdleScreensIndexs: having(screens, 'IdleScreen'),
    PitScreensIndexs: having(screens, 'PitScreen'),
    MainPreviewIndex: mainPreviewIndex(screens),
  };
  return {
    ...metadata,
    ...Object.fromEntries(Object.entries(values).filter(([key]) => key in metadata)),
  };
}
