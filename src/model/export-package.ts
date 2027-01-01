import { strToU8, zipSync } from 'fflate';
import type { DashboardFile, DashboardPackage, PackageFile } from './dashboard';
import { withoutUnusedCopies } from './edit-images';
import { serializeDjson, serializeMetadata } from './export-djson';

/** Makes the `.ressources` of a file from its images. */
export type ZipImages = (images: readonly PackageFile[]) => Uint8Array;

/**
 * The files of the dashboard folder, with paths relative to it and `/`-separated. `zip` lets a
 * caller that writes version after version keep what it zipped last.
 */
export function writeDashboardFolder(
  dashboardPackage: DashboardPackage,
  zip: ZipImages = zipImages,
): PackageFile[] {
  return [
    ...[dashboardPackage.main, ...dashboardPackage.widgets].flatMap((file) =>
      dashboardFiles(file, zip),
    ),
    ...dashboardPackage.fonts.map(({ path, bytes }) => ({ path, bytes })),
    ...dashboardPackage.otherFiles,
  ];
}

/** The bytes of a `.simhubdash` file (layout: docs/format/package.md). */
export function writeSimhubdash(dashboardPackage: DashboardPackage): Uint8Array {
  return zipDashboardFolder(
    dashboardPackage.folderName,
    writeDashboardFolder(withoutUnusedCopies(dashboardPackage)),
  );
}

/** The bytes of a `.simhubdash` file with `files` in its folder. */
export function zipDashboardFolder(folderName: string, files: readonly PackageFile[]): Uint8Array {
  return zipSync(
    Object.fromEntries(
      files.map(({ path, bytes }) => [`${folderName}\\${path.replaceAll('/', '\\')}`, bytes]),
    ),
  );
}

function dashboardFiles(file: DashboardFile, zip: ZipImages): PackageFile[] {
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
    files.push({ path: `${file.fileName}.ressources`, bytes: zip(file.images) });
  }
  return files;
}

// A fixed time, so that the same images always give the same bytes and are not saved again.
const ZIP_TIME = new Date(1980, 0, 1);

export function zipImages(images: readonly PackageFile[]): Uint8Array {
  return zipSync(Object.fromEntries(images.map((image) => [image.path, image.bytes])), {
    mtime: ZIP_TIME,
  });
}
