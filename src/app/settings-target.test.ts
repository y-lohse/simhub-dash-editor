import { describe, expect, it } from 'vitest';
import type { DashboardFile, DashboardPackage, Screen } from '../model/dashboard';
import { isOneScreenWidget, sameTarget, settingsTarget } from './settings-target';

const file = (fileName: string, count: number): DashboardFile => ({
  fileName,
  dashboard: { Screens: Array.from({ length: count }, (): Screen => ({ Items: [] })) },
  metadata: null,
  images: null,
});

const main = file('Main.djson', 1);
const none = file('None.djson', 0);
const one = file('One.djson', 1);
const two = file('Two.djson', 2);
const dashboardPackage: DashboardPackage = {
  folderName: 'Main',
  main,
  widgets: [none, one, two],
  fonts: [],
  otherFiles: [],
};

describe('settingsTarget', () => {
  it('keeps a widget apart from its only screen', () => {
    for (const asked of [null, 0]) {
      expect(settingsTarget(one, asked)).toEqual({
        file: one,
        showsFile: asked === null,
        screenIndex: asked,
      });
    }
  });

  it('keeps the dashboard apart from its only screen', () => {
    expect(isOneScreenWidget(dashboardPackage, main)).toBe(false);
    expect(settingsTarget(main, null)).toEqual({
      file: main,
      showsFile: true,
      screenIndex: null,
    });
    expect(settingsTarget(main, 0)).toEqual({
      file: main,
      showsFile: false,
      screenIndex: 0,
    });
  });

  it('keeps a widget with several screens apart from them', () => {
    const own = settingsTarget(two, null);
    const second = settingsTarget(two, 1);
    expect(own).toEqual({ file: two, showsFile: true, screenIndex: null });
    expect(second).toEqual({ file: two, showsFile: false, screenIndex: 1 });
    expect(sameTarget(own, second)).toBe(false);
    expect(sameTarget(second, settingsTarget(two, 1))).toBe(true);
  });

  it('gives the file when it has no screen to show', () => {
    expect(settingsTarget(none, 0)).toEqual({
      file: none,
      showsFile: true,
      screenIndex: null,
    });
  });
});
