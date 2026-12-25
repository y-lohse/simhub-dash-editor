import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { fileIdentity } from '../model/file-identity';
import type { Size } from './geometry';

export interface LoadedImage<Bitmap> {
  bitmap: Bitmap;
  /** The descriptor's `Width` × `Height` (docs/format/package.md); null when it lacks either. */
  size: Size | null;
}

export interface LoadedImages<Bitmap> {
  /** By their `Images` descriptor's `Name`. */
  images: ReadonlyMap<string, LoadedImage<Bitmap>>;
  /** Images that could not be decoded. */
  warnings: string[];
}

/**
 * Decodes every image `file`'s `Images` describes, from its `.ressources` entry, and resolves once
 * each has been decoded or has failed. A descriptor without a Name, Extension or entry is skipped:
 * import already reported it.
 */
export async function loadImages<Bitmap>(
  file: DashboardFile,
  decode: (bytes: Uint8Array) => Promise<Bitmap>,
): Promise<LoadedImages<Bitmap>> {
  const images = new Map<string, LoadedImage<Bitmap>>();
  const warnings: string[] = [];
  const results = await Promise.all(
    (file.dashboard.Images ?? []).map(async ({ Name, Extension, Width, Height }) => {
      if (Name === undefined || Extension === undefined) return null;
      const entry = file.images?.find((image) => image.path === `${Name}${Extension}`);
      if (entry === undefined) return null;
      const size =
        Width === undefined || Height === undefined ? null : { width: Width, height: Height };
      try {
        const image = { bitmap: await decode(entry.bytes), size };
        return { ok: true as const, name: Name, image };
      } catch (error) {
        return {
          ok: false as const,
          warning: `${file.fileName}: image "${Name}" cannot be decoded (${String(error)}); items showing it are drawn as placeholders.`,
        };
      }
    }),
  );
  for (const result of results) {
    if (result === null) continue;
    if (result.ok) images.set(result.name, result.image);
    else warnings.push(result.warning);
  }
  return { images, warnings };
}

/** Each file's images by its `fileIdentity`, so that they stay with a renamed one. */
export async function loadDashboardImages<Bitmap>(
  dashboardPackage: DashboardPackage,
  decode: (bytes: Uint8Array) => Promise<Bitmap>,
): Promise<ReadonlyMap<string, LoadedImages<Bitmap>>> {
  const files = [dashboardPackage.main, ...dashboardPackage.widgets];
  return new Map(
    await Promise.all(
      files.map(async (file) => [fileIdentity(file), await loadImages(file, decode)] as const),
    ),
  );
}

/** The browser's decoder for `loadImages`. */
export function decodeImageBitmap(bytes: Uint8Array): Promise<ImageBitmap> {
  // A copy: `Blob` does not take a view that may be backed by a `SharedArrayBuffer`.
  return createImageBitmap(new Blob([new Uint8Array(bytes)]));
}
