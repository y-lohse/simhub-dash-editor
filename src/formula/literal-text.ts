const ESCAPES = new Map([
  ['\\', '\\\\'],
  ["'", "\\'"],
  ['\n', '\\n'],
  ['\r', '\\r'],
  ['\t', '\\t'],
]);

/** The formula whose result is the text `value`. */
export function literalText(value: string): string {
  let quoted = '';
  for (const character of value) {
    const code = character.charCodeAt(0);
    quoted +=
      ESCAPES.get(character) ??
      (code < 32 ? `\\u${code.toString(16).padStart(4, '0')}` : character);
  }
  return `'${quoted}'`;
}
