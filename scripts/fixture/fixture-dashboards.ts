import { fileURLToPath } from 'node:url';

export interface FixtureDashboard {
  id: string;
  path: string;
  kind: 'folder' | 'simhubdash';
}

const fixturePath = (path: string) =>
  fileURLToPath(new URL(`../../fixtures/${path}`, import.meta.url));

/** The committed Revision Endurance (`fixtures/revision-endurance/`), as a folder and as a package. */
export const revisionEndurance: FixtureDashboard[] = [
  {
    id: 'Revision Endurance',
    path: fixturePath('revision-endurance/Revision Endurance'),
    kind: 'folder',
  },
  {
    id: 'Revision Endurance.simhubdash',
    path: fixturePath('revision-endurance/Revision Endurance.simhubdash'),
    kind: 'simhubdash',
  },
];

/** The authored import cases (`fixtures/import-cases/`): package structure, not visuals. */
export const importCases: FixtureDashboard = {
  id: 'Import cases',
  path: fixturePath('import-cases/Import cases'),
  kind: 'folder',
};

/** The authored visual fixtures: `fixtures/regression/` (confirmed in SimHub) and `fixtures/to-confirm/`. */
export const regressionAndToConfirm: FixtureDashboard[] = [
  { id: 'fixtures/regression', path: fixturePath('regression'), kind: 'folder' },
  { id: 'fixtures/to-confirm', path: fixturePath('to-confirm'), kind: 'folder' },
];
