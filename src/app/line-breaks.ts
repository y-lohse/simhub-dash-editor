// The code editor counts every line break as one character, `\n`. These keep the breaks a formula
// already has, so that an edit changes only what was edited.

/** A replacement of the offsets `from` to `to` of the normalised text. */
export interface TextChange {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

export function normaliseLineBreaks(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/**
 * `original` with `changes` made to its normalised text, in order of position and not overlapping.
 * New line breaks are written as the first one of `original`, `\n` when it has none.
 */
export function applyChanges(original: string, changes: readonly TextChange[]): string {
  const lineBreak = /\r\n?|\n/.exec(original)?.[0] ?? '\n';
  let result = '';
  let copied = 0;
  let offset = 0;
  let normalised = 0;
  const offsetOf = (position: number) => {
    for (; normalised < position; normalised++) {
      offset += original.startsWith('\r\n', offset) ? 2 : 1;
    }
    return offset;
  };
  for (const { from, to, insert } of changes) {
    const start = offsetOf(from);
    result += original.slice(copied, start) + insert.replaceAll('\n', lineBreak);
    copied = offsetOf(to);
  }
  return result + original.slice(copied);
}
