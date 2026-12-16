import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readSimhubdash } from '../../src/model/dashboard-files';
import { packageDashboardFolder, toConfirmFolder, toConfirmPackage } from './package-fixture';

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

describe('packageDashboardFolder', () => {
  const bytes = packageDashboardFolder(toConfirmFolder);

  it('puts every file under the folder name with \\ separators, without the README', () => {
    expect(Object.keys(unzipSync(bytes)).sort()).toEqual([
      'to-confirm\\OFL.txt',
      'to-confirm\\_SHFonts\\TurretRoad-Medium.ttf',
      'to-confirm\\_SHFonts\\TurretRoad-Regular.ttf',
      'to-confirm\\feature-widget.djson',
      'to-confirm\\to-confirm.djson',
      'to-confirm\\to-confirm.djson.metadata',
      'to-confirm\\to-confirm.djson.ressources',
    ]);
  });

  it('gives a package that reads as the to-confirm dashboard with its widget', () => {
    const read = readSimhubdash(bytes);
    if (!read.ok) throw new Error(read.error.message);

    expect(read.warnings).toEqual([]);
    expect(read.files.folderName).toBe('to-confirm');
    expect(read.files.main.name).toBe('to-confirm');
    expect(read.files.widgets.map((widget) => widget.name)).toEqual(['feature-widget']);
  });

  it('matches the committed fixtures/to-confirm.simhubdash', () => {
    expect(
      sha256(new Uint8Array(readFileSync(toConfirmPackage))),
      'fixtures/to-confirm.simhubdash is out of date: run `npm run fixture:package` and commit it',
    ).toBe(sha256(bytes));
  });
});
