import type { DashboardPackage } from '../model/dashboard';

/** Whether both packages describe and hold the same images, so that nothing has to be loaded. */
export function sameImages(a: DashboardPackage, b: DashboardPackage): boolean {
  if (a === b) return true;
  const files = [a.main, ...a.widgets];
  const others = [b.main, ...b.widgets];
  return (
    files.length === others.length &&
    files.every((file, i) => {
      const other = others[i];
      return (
        file.fileName === other?.fileName &&
        file.images === other.images &&
        file.dashboard.Images === other.dashboard.Images
      );
    })
  );
}

/** The bytes of every image file of the package. */
export function imageBytes({ main, widgets }: DashboardPackage): Uint8Array[] {
  return [main, ...widgets].flatMap((file) => (file.images ?? []).map((image) => image.bytes));
}
