// The problems marked in the formula editor's text, which counts every line break as one.
import { checkFormula, type FormulaMark } from '../formula/check-formula';
import type { FormulaFailure } from '../live/live-formula';
import { textareaText } from './line-endings';

/** Why the live computation of `source`, a formula as the file holds it, failed. */
export type ComputingFailure = FormulaFailure & { readonly source: string };

/** The offset in the editor's text of the offset `position` of `source`. */
export function editorOffset(source: string, position: number): number {
  return textareaText(source.slice(0, position)).length;
}

/** What to mark in `text`; a `failure` of another text is behind and left out. */
export function editorMarks(
  text: string,
  variables: readonly string[],
  failure: ComputingFailure | null,
): FormulaMark[] {
  const marks = checkFormula(text, variables);
  if (
    failure === null ||
    textareaText(failure.source) !== text ||
    marks.some((mark) => mark.message === failure.message)
  ) {
    return marks;
  }
  const computing: FormulaMark = {
    severity: 'error',
    message: failure.message,
    from: editorOffset(failure.source, failure.from),
    to: editorOffset(failure.source, failure.to),
    unfinished: false,
  };
  return [...marks, computing].sort((a, b) => a.from - b.from);
}

/** What a place asked for from outside selects: the mark starting there, else only the place. */
export function placeAt(
  marks: readonly FormulaMark[],
  position: number,
): { from: number; to: number } {
  const starting = marks.filter((mark) => mark.from === position);
  const found = starting.find((mark) => mark.severity === 'error') ?? starting[0];
  return found ?? { from: position, to: position };
}

/**
 * Whether a mark waits for a pause in typing: what is still being written, at the cursor or at the
 * end of the text, is not yet wrong.
 */
export function waitsForPause({ from, to, unfinished }: FormulaMark, cursor: number): boolean {
  return unfinished || (from <= cursor && cursor <= to);
}
