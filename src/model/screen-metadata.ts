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

function updated(metadata: DashboardMetadata, screens: readonly Screen[]): DashboardMetadata {
  const having = (role: 'InGameScreen' | 'IdleScreen' | 'PitScreen') =>
    screens.flatMap((screen, index) => (screen[role] === true ? [index] : []));
  const inGame = having('InGameScreen');
  const idle = having('IdleScreen');
  const values = {
    ScreenCount: screens.length,
    InGameScreensIndexs: inGame,
    IdleScreensIndexs: idle,
    PitScreensIndexs: having('PitScreen'),
    MainPreviewIndex: inGame[0] ?? idle[0] ?? 0,
  };
  return {
    ...metadata,
    ...Object.fromEntries(Object.entries(values).filter(([key]) => key in metadata)),
  };
}
