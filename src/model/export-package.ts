import { strToU8, zipSync } from 'fflate';
import type { DashboardFile, DashboardPackage, PackageFile } from './dashboard';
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
      writeDashboardFolder(dashboardPackage).map((file) => [
        `${dashboardPackage.folderName}\\${file.path.replaceAll('/', '\\')}`,
        file.bytes,
      ]),
    ),
  );
}

function dashboardFiles(file: DashboardFile): PackageFile[] {
  const files = [{ path: file.fileName, bytes: strToU8(serializeDjson(file.dashboard)) }];
  if (file.metadata !== null) {
    files.push({
      path: `${file.fileName}.metadata`,
      bytes: strToU8(serializeMetadata(file.metadata)),
    });
  }
  if (file.images !== null) {
    files.push({
      path: `${file.fileName}.ressources`,
      bytes: zipSync(Object.fromEntries(file.images.map((image) => [image.path, image.bytes]))),
    });
  }
  return files;
}
