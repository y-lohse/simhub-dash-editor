import { describe, expect, it } from 'vitest';
import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { renameWidget } from '../model/edit-widgets';
import { asNewFile, fileIdentity } from '../model/file-identity';
import { browserScreenAssets } from './browser-screen-assets';

const file = (fileName: string): DashboardFile =>
  asNewFile({ fileName, dashboard: {}, metadata: null, images: null });

describe('browserScreenAssets', () => {
  it('still has the images loaded for a widget once it is renamed', () => {
    const main = file('Dash.djson');
    const dial = file('Dial.djson');
    const before: DashboardPackage = {
      folderName: 'Dash',
      main,
      widgets: [dial],
      fonts: [],
      otherFiles: [],
    };
    const images = new Map([
      [fileIdentity(main), { images: new Map(), warnings: [] }],
      [fileIdentity(dial), { images: new Map(), warnings: [] }],
    ]);
    const after = renameWidget(before, 'Dial.djson', 'Gauge').dashboardPackage;
    const fonts = { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() };
    const assets = browserScreenAssets(after, after.main, fonts, images);
    expect(assets.images).toBe(images.get(fileIdentity(main))?.images);
    expect(assets.widgets.get('gauge.djson')?.images).toBe(images.get(fileIdentity(dial))?.images);
  });
});
