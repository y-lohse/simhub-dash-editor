// What the lists of images and fonts say of an entry.

export function usesLabel(uses: number): string {
  return uses === 0 ? 'not used' : `${String(uses)} ${uses === 1 ? 'use' : 'uses'}`;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${String(Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
