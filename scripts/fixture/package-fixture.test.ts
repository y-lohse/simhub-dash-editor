import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readSimhubdash } from '../../src/model/dashboard-files';
import { featureTestFolder, packageDashboardFolder } from './package-fixture';

describe('packageDashboardFolder', () => {
  const bytes = packageDashboardFolder(featureTestFolder);

  it('puts every file under the folder name with \\ separators, without the README and screenshots', () => {
    expect(Object.keys(unzipSync(bytes)).sort()).toEqual([
      'feature-test\\OFL.txt',
      'feature-test\\_SHFonts\\TurretRoad-Medium.ttf',
      'feature-test\\_SHFonts\\TurretRoad-Regular.ttf',
      'feature-test\\feature-test.djson',
      'feature-test\\feature-test.djson.metadata',
      'feature-test\\feature-test.djson.ressources',
      'feature-test\\feature-widget.djson',
    ]);
  });

  it('gives a package that reads as the feature-test dashboard with its widget', () => {
    const read = readSimhubdash(bytes);
    if (!read.ok) throw new Error(read.error.message);

    expect(read.warnings).toEqual([]);
    expect(read.files.folderName).toBe('feature-test');
    expect(read.files.main.name).toBe('feature-test');
    expect(read.files.widgets.map((widget) => widget.name)).toEqual(['feature-widget']);
  });
});
