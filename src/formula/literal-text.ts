const ESCAPES = new Map([
  ['\\', '\\\\'],
  ["'", "\\'"],
  ['\n', '\\n'],
  ['\r', '\\r'],
  ['\t', '\\t'],
]);

/**
 * The formula whose result is `value`: quoted text, a number with a dot, `true` or `false`. Empty for
 * a number that no formula writes (infinite or not a number).
 */
export function literalText(value: string | number | boolean): string {
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    const text = String(value);
    return /[.e]/.test(text) ? text : `${text}.0`;
  }
  let quoted = '';
  for (const character of value) {
    const code = character.charCodeAt(0);
    quoted +=
      ESCAPES.get(character) ??
      (code < 32 ? `\\u${code.toString(16).padStart(4, '0')}` : character);
  }
  return `'${quoted}'`;
}
