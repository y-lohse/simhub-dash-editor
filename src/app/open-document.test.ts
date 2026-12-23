import { describe, expect, it } from 'vitest';
import type { DashboardPackage } from '../model/dashboard';
import { startHistory, undone } from './history';
import { changeDocument, editDocument, type OpenDocument } from './open-document';

const dashboardPackage: DashboardPackage = {
  folderName: 'Test',
  main: { fileName: 'Test.djson', dashboard: {}, metadata: null, images: null },
  widgets: [],
  fonts: [],
  otherFiles: [],
};
const document: OpenDocument = {
  id: 3,
  history: startHistory(dashboardPackage),
  warnings: ['imported'],
};
const change = () => ({ ...dashboardPackage, folderName: 'Changed' });

describe('editDocument', () => {
  it('replaces the package and stays the same document', () => {
    const edited = change();
    const after = editDocument(document, 3, () => edited);
    expect(after?.history.present).toBe(edited);
    expect(after?.id).toBe(3);
    expect(after?.warnings).toBe(document.warnings);
  });

  it('is the same object when the edit changes nothing', () => {
    expect(editDocument(document, 3, (current) => current)).toBe(document);
  });

  it('ignores an edit made in a dashboard that is no longer open', () => {
    expect(editDocument(document, 2, change)).toBe(document);
    expect(editDocument(null, 2, change)).toBeNull();
  });
});

describe('changeDocument', () => {
  it('ignores an undo in a dashboard that is no longer open', () => {
    const edited = editDocument(document, 3, change);
    expect(changeDocument(edited, 2, undone)).toBe(edited);
    expect(changeDocument(edited, 3, undone)?.history.present).toBe(dashboardPackage);
  });

  it('is the same object when there is nothing to undo', () => {
    expect(changeDocument(document, 3, undone)).toBe(document);
  });
});
