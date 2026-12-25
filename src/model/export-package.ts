import { strToU8, zipSync } from 'fflate';
import type { DashboardFile, DashboardPackage, PackageFile } from './dashboard';
import { withoutUnusedCopies } from './edit-images';
import { serializeDjson, serializeMetadata } from './export-djson';

/** The files of the dashboard folder, with paths relative to it and `/`-separated. */
export function writeDashboardFolder(dashboardPackage: DashboardPackage): PackageFile[] {
  return [
    ...[dashboardPackage.main, ...dashboardPackage.widgets].flatMap(dashboardFiles),
    ...dashboardPackage.fonts.map(({ path, bytes }) => ({ path, bytes })),
    ...dashboardPackage.otherFiles,
  ];
}

/** The bytes of a `.simhubdash` file (layout: docs/format/package.md). */
export function writeSimhubdash(dashboardPackage: DashboardPackage): Uint8Array {
  return zipSync(
    Object.fromEntries(
      writeDashboardFolder(withoutUnusedCopies(dashboardPackage)).map((file) => [
        `${dashboardPackage.folderName}\\${file.path.replaceAll('/', '\\')}`,
        file.bytes,
      ]),
    ),
  );
}

function dashboardFiles(file: DashboardFile): PackageFile[] {
  const files: PackageFile[] = [
    { path: file.fileName, bytes: strToU8(serializeDjson(file.dashboard)) },
  ];
  if (file.metadata !== null) {
    files.push({
      path: `${file.fileName}.metadata`,
      bytes: strToU8(serializeMetadata(file.metadata)),
    });
  }
  if (file.images !== null) {
    files.push({ path: `${file.fileName}.ressources`, bytes: ressources(file.images) });
  }
  return files;
}

// One zip for each list of images: the versions the undo history keeps share their lists, and what
// is saved of each would otherwise hold every picture again.
const zipped = new WeakMap<readonly PackageFile[], Uint8Array>();

function ressources(images: readonly PackageFile[]): Uint8Array {
  let bytes = zipped.get(images);
  if (bytes === undefined) {
    bytes = zipSync(Object.fromEntries(images.map((image) => [image.path, image.bytes]))).slice();
    zipped.set(images, bytes);
  }
  return bytes;
}
