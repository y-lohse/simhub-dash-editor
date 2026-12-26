import type { DashboardPackage } from '../model/dashboard';
import { writeSimhubdash } from '../model/export-package';

/**
 * Downloads the package as `<folder>.simhubdash`. `onMade` is called when the file is made, and what
 * it starts goes first: the page may be left as soon as the download is there.
 */
export async function downloadSimhubdash(
  dashboardPackage: DashboardPackage,
  onMade: () => void,
): Promise<void> {
  const bytes = writeSimhubdash(dashboardPackage);
  onMade();
  await new Promise((resolve) => setTimeout(resolve));
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${dashboardPackage.folderName}.simhubdash`;
  link.click();
  URL.revokeObjectURL(url);
}
