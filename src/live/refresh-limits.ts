// How SimHub limits how often an item or a screen is updated: docs/format/simhub-item-model.md,
// "Refresh limits in a frame".

/** The keys that limit how often an item or a screen is computed. */
export interface RefreshLimits {
  readonly RenderingSkip?: number;
  readonly MinimumRefreshIntervalMS?: number;
}

/** When an item or a screen with limits was last computed, and the limits it had then. */
export interface RefreshState {
  readonly lastMs: number;
  /** The frames it was not computed in since then. */
  skipped: number;
  readonly renderingSkip: number;
  readonly intervalMs: number;
}

/**
 * Whether the item or screen under `key` is computed this frame; when it is not, the frame counts
 * as skipped.
 */
export function refreshDue(
  refreshes: Map<string, RefreshState>,
  key: string,
  nowMs: number,
): boolean {
  const last = refreshes.get(key);
  if (last === undefined) return true;
  if (last.skipped >= last.renderingSkip && nowMs - last.lastMs >= last.intervalMs) return true;
  last.skipped++;
  return false;
}

/** Records that the item or screen under `key` was computed at `nowMs`, with these limits. */
export function refreshed(
  refreshes: Map<string, RefreshState>,
  key: string,
  limits: RefreshLimits,
  nowMs: number,
): void {
  const intervalMs = limit(limits.MinimumRefreshIntervalMS);
  // The interval, when set, decides alone; RenderingSkip only applies without one.
  const renderingSkip = intervalMs > 0 ? 0 : limit(limits.RenderingSkip);
  if (renderingSkip === 0 && intervalMs === 0) refreshes.delete(key);
  else refreshes.set(key, { lastMs: nowMs, skipped: 0, renderingSkip, intervalMs });
}

function limit(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;
}
