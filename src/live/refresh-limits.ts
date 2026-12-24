// How SimHub limits how often an item or a screen is updated: docs/format/simhub-item-model.md,
// "Refresh limits in a frame".
import type { DashboardFile, Item, Screen } from '../model/dashboard';

/** The keys that limit how often an item or a screen is computed. */
export interface RefreshLimits {
  readonly RenderingSkip?: number;
  readonly MinimumRefreshIntervalMS?: number;
}

/** What an item or a screen is computed from; an edit makes new objects of what it changed. */
export interface RefreshSource {
  readonly node: Item | Screen;
  /** The files whose content it can show through a widget; none for an item without content. */
  readonly widgetFiles: readonly DashboardFile[];
  /** The dashboard's size, which formulas read: a change is computed at once. */
  readonly size: string;
}

/** When an item or a screen with limits was last computed, and the limits it had then. */
export interface RefreshState {
  readonly source: RefreshSource;
  readonly lastMs: number;
  /** The frames it was not computed in since then. */
  skipped: number;
  readonly renderingSkip: number;
  readonly intervalMs: number;
}

/**
 * Whether the item or screen under `key` is computed this frame: always when it was edited since
 * its last computation. When it is not, the frame counts as skipped.
 */
export function refreshDue(
  refreshes: Map<string, RefreshState>,
  key: string,
  source: RefreshSource,
  nowMs: number,
): boolean {
  const last = refreshes.get(key);
  if (last === undefined || !sameSource(last.source, source)) return true;
  if (last.skipped >= last.renderingSkip && nowMs - last.lastMs >= last.intervalMs) return true;
  last.skipped++;
  return false;
}

/** Records that the item or screen under `key` was computed from `source` at `nowMs`, with these limits. */
export function refreshed(
  refreshes: Map<string, RefreshState>,
  key: string,
  source: RefreshSource,
  limits: RefreshLimits,
  nowMs: number,
): void {
  const intervalMs = limit(limits.MinimumRefreshIntervalMS);
  // The interval, when set, decides alone; RenderingSkip only applies without one.
  const renderingSkip = intervalMs > 0 ? 0 : limit(limits.RenderingSkip);
  if (renderingSkip === 0 && intervalMs === 0) refreshes.delete(key);
  else refreshes.set(key, { source, lastMs: nowMs, skipped: 0, renderingSkip, intervalMs });
}

function sameSource(a: RefreshSource, b: RefreshSource): boolean {
  return (
    a.node === b.node &&
    a.size === b.size &&
    a.widgetFiles.length === b.widgetFiles.length &&
    a.widgetFiles.every((file, i) => file === b.widgetFiles[i])
  );
}

function limit(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;
}
