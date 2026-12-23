import { describe, expect, it } from 'vitest';
import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { renameScreen } from '../model/edit-dashboard';
import { imageBytes, sameImages } from './dashboard-images';

const file = (fileName: string, bytes: Uint8Array): DashboardFile => ({
  fileName,
  dashboard: { Screens: [{ Name: 'Main' }], Images: [{ Name: 'logo', Extension: '.png' }] },
  metadata: null,
  images: [{ path: 'logo.png', bytes }],
});
const logo = new Uint8Array([1]);
const other = new Uint8Array([2]);
const dashboard: DashboardPackage = {
  folderName: 'Test',
  main: file('Test.djson', logo),
  widgets: [file('Widget.djson', other)],
  fonts: [],
  otherFiles: [],
};

describe('sameImages', () => {
  it('holds after an edit that leaves the images alone', () => {
    expect(sameImages(dashboard, renameScreen(dashboard, 'Test.djson', 0, 'new'))).toBe(true);
    expect(sameImages(dashboard, renameScreen(dashboard, 'Widget.djson', 0, 'new'))).toBe(true);
  });

  it('fails when an image, its description or the files change', () => {
    const { main, widgets } = dashboard;
    const undescribed = { ...main, dashboard: { ...main.dashboard, Images: [] } };
    const renamed = widgets.map((widget) => ({ ...widget, fileName: 'Renamed.djson' }));
    for (const changed of [
      { main: { ...main, images: [] } },
      { main: undescribed },
      { widgets: [] },
      { widgets: renamed },
    ]) {
      expect(sameImages(dashboard, { ...dashboard, ...changed })).toBe(false);
    }
  });
});

describe('imageBytes', () => {
  it('lists the image files of the main file and the widgets', () => {
    expect(imageBytes(dashboard)).toEqual([logo, other]);
  });
});
