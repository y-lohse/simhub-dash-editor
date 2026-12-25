import type { Renamed } from '../model/rename-variable';

/** What a rename from `from` to `to` could not do; null when it did all. */
export function renameNotice(
  from: string,
  to: string,
  { left, passedTwice }: Pick<Renamed, 'left' | 'passedTwice'>,
): string | null {
  const parts: string[] = [];
  if (left.length > 0) {
    const places = left.map(({ place, reason }) => `${place} (${reason})`).join('; ');
    parts.push(
      `“${from}” is now “${to}”. Check these formulas: they were not changed and may still use the old name: ${places}.`,
    );
  }
  if (passedTwice.length > 0) {
    parts.push(
      `These widgets already passed a value called “${to}”, and only the first of the two counts: ${passedTwice.join('; ')}.`,
    );
  }
  return parts.length === 0 ? null : parts.join(' ');
}
