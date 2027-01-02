// Where the guides of a grid go: docs/decisions/0036-guides-from-a-grid.md.
import { newGuide, type Guide } from './guides';

/** The guides of a grid and whether they take the place of the screen's. */
export interface Grid {
  readonly guides: readonly Guide[];
  readonly replace: boolean;
}

/** Null while a value is wrong or there is no column or row. */
export function toGrid(columns: GridAxisRead, rows: GridAxisRead, replace: boolean): Grid | null {
  if (columns.positions === null || rows.positions === null) return null;
  const guides = [
    ...columns.positions.map((at) => newGuide('x', at)),
    ...rows.positions.map((at) => newGuide('y', at)),
  ];
  return guides.length === 0 ? null : { guides, replace };
}

export const MAX_GRID_COUNT = 100;

/** What is typed for the columns or for the rows; an empty text is 0. */
export interface GridTexts {
  readonly count: string;
  readonly gap: string;
  /** The margins on the left or top, and on the right or bottom. */
  readonly before: string;
  readonly after: string;
}

export interface GridAxisRead {
  /** Where the guides go, in order; null when a value is wrong or does not fit. */
  readonly positions: readonly number[] | null;
  /** Why, for each field to blame. */
  readonly problems: Partial<Record<keyof GridTexts, string>>;
}

const NOT_A_NUMBER = 'Type a whole number, 0 or more.';

function wholeNumber(text: string): number | null {
  const typed = text.trim();
  return /^\d*$/.test(typed) ? Number(typed) : null;
}

/**
 * The text of a field after `steps` by key, never one the field refuses by itself; null leaves a
 * text that is no whole number as it is.
 */
export function stepGridText(field: keyof GridTexts, text: string, steps: number): string | null {
  const value = wholeNumber(text);
  if (value === null) return null;
  const max = field === 'count' ? MAX_GRID_COUNT : Number.MAX_SAFE_INTEGER;
  return String(Math.min(max, Math.max(0, value + steps)));
}

/** The columns or rows typed for a screen `length` pixels long. */
export function readGridAxis(length: number, texts: GridTexts): GridAxisRead {
  const count = wholeNumber(texts.count);
  const gap = wholeNumber(texts.gap);
  const before = wholeNumber(texts.before);
  const after = wholeNumber(texts.after);
  if (count === null || gap === null || before === null || after === null) {
    const wrong = (value: number | null) => (value === null ? NOT_A_NUMBER : undefined);
    const problems = Object.entries({
      count: wrong(count),
      gap: wrong(gap),
      before: wrong(before),
      after: wrong(after),
    }).filter(([, problem]) => problem !== undefined);
    return { positions: null, problems: Object.fromEntries(problems) };
  }
  if (count > MAX_GRID_COUNT) {
    return { positions: null, problems: { count: `At most ${String(MAX_GRID_COUNT)}.` } };
  }
  if (count === 0) return { positions: [], problems: {} };
  // What the columns or rows share; each needs a pixel.
  const room = Math.floor(length) - before - after - gap * (count - 1);
  if (room < count) {
    const left = String(Math.max(0, room));
    return {
      positions: null,
      problems: { count: `Does not fit: margins and gaps leave ${left} px.` },
    };
  }
  // Each edge is rounded from the start, so that the sizes differ by 1 px at most.
  const edge = (index: number, gaps: number) =>
    before + Math.round((index * room) / count) + gaps * gap;
  const positions = Array.from({ length: count }, (_, i) => [edge(i, i), edge(i + 1, i)]).flat();
  // Without a gap, neighbours share a guide.
  return { positions: [...new Set(positions)], problems: {} };
}
