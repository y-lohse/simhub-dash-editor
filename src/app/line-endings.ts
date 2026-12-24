// A textarea, like the code editor, holds every line break as `\n`, whatever the file has.

/** `text` as a textarea holds it. */
export function textareaText(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/**
 * What was typed in a textarea, with the line breaks of the text it replaces (its first one); `\r\n`,
 * as SimHub on Windows writes, when that had none.
 */
export function withLineEndingsOf(typed: string, replaced: string): string {
  return textareaText(typed).replaceAll('\n', lineEndingOf(replaced));
}

/** A replacement of the offsets `from` to `to` of a text as the code editor holds it. */
export interface TextChange {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

/**
 * `original` with `changes` made to it as the code editor holds it, in order of position and not
 * overlapping: every line break as `\n`, like a textarea. What was not changed stays as it was.
 */
export function applyChanges(original: string, changes: readonly TextChange[]): string {
  const ending = lineEndingOf(original);
  let result = '';
  let copied = 0;
  let offset = 0;
  let held = 0;
  const offsetOf = (position: number) => {
    for (; held < position; held++) offset += original.startsWith('\r\n', offset) ? 2 : 1;
    return offset;
  };
  for (const { from, to, insert } of changes) {
    const start = offsetOf(from);
    result += original.slice(copied, start) + insert.replaceAll('\n', ending);
    copied = offsetOf(to);
  }
  return result + original.slice(copied);
}

function lineEndingOf(text: string): string {
  return /\r\n|\r|\n/.exec(text)?.[0] ?? '\r\n';
}
