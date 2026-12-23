import { describe, expect, it } from 'vitest';
import type { DashboardPackage } from '../model/dashboard';
import { editDocument, type OpenDocument } from './open-document';

const dashboardPackage: DashboardPackage = {
  folderName: 'Test',
  main: { fileName: 'Test.djson', dashboard: {}, metadata: null, images: null },
  widgets: [],
  fonts: [],
  otherFiles: [],
};
const document: OpenDocument = { id: 3, dashboardPackage, warnings: ['imported'] };

describe('editDocument', () => {
  it('replaces the package and stays the same document', () => {
    const edited = { ...dashboardPackage };
    const after = editDocument(document, 3, () => edited);
    expect(after?.dashboardPackage).toBe(edited);
    expect(after).toEqual(document);
  });

  it('is the same object when the edit changes nothing', () => {
    expect(editDocument(document, 3, (current) => current)).toBe(document);
  });

  it('ignores an edit made in a dashboard that is no longer open', () => {
    expect(editDocument(document, 2, () => ({ ...dashboardPackage }))).toBe(document);
    expect(editDocument(null, 2, () => ({ ...dashboardPackage }))).toBeNull();
  });
});
