import type { DashboardPackage } from '../model/dashboard';
import { writeSimhubdash } from '../model/export-package';

/** Downloads the package as `<folder>.simhubdash`. */
export function downloadSimhubdash(dashboardPackage: DashboardPackage): void {
  const bytes = writeSimhubdash(dashboardPackage);
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${dashboardPackage.folderName}.simhubdash`;
  link.click();
  URL.revokeObjectURL(url);
}
