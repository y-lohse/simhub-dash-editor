import { fileURLToPath } from 'node:url';

export interface FixtureDashboard {
  id: string;
  path: string;
  kind: 'folder' | 'simhubdash';
}

const fixtureDir = (path: string) =>
  fileURLToPath(new URL(`../../fixtures/revision-endurance/${path}`, import.meta.url));

/** The committed Revision Endurance (`fixtures/revision-endurance/`), as a folder and as a package. */
export const revisionEndurance: FixtureDashboard[] = [
  { id: 'Revision Endurance', path: fixtureDir('Revision Endurance'), kind: 'folder' },
  {
    id: 'Revision Endurance.simhubdash',
    path: fixtureDir('Revision Endurance.simhubdash'),
    kind: 'simhubdash',
  },
];
