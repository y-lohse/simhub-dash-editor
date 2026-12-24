// A textarea holds every line break as `\n`, whatever the file has.

/** `text` as a textarea holds it. */
export function textareaText(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/**
 * What was typed in a textarea, with the line breaks of the text it replaces (its first one); `\r\n`,
 * as SimHub on Windows writes, when that had none.
 */
export function withLineEndingsOf(typed: string, replaced: string): string {
  const ending = /\r\n|\r|\n/.exec(replaced)?.[0] ?? '\r\n';
  return textareaText(typed).replaceAll('\n', ending);
}
