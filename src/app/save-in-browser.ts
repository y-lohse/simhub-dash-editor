import { writeSaved } from './browser-store';
import { NO_GUIDES } from './guides';
import {
  filePicturesAreOld,
  hasUnexportedChanges,
  packageForFiles,
  type OpenDocument,
} from './open-document';
import { toStored, type StoredPlace } from './stored-dashboard';

/** Replaces the browser's copy; `place` is null for a dashboard that is kept there only. */
export function saveInBrowser(document: OpenDocument, place: StoredPlace | null): Promise<void> {
  const record = toStored(
    packageForFiles(document),
    hasUnexportedChanges(document),
    filePicturesAreOld(document),
    document.testState,
    document.history.present.source.keptData === null ? document.history.present.guides : NO_GUIDES,
  );
  return writeSaved(place === null ? record : { ...record, place });
}
