import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { formulaProblems, setProblemContext, shownMarks, typingPaused } from './code-problems';
import { editorMarks, type ComputingFailure } from './editor-problems';

const failure = (
  source: string,
  message: string,
  from: number,
  to = source.length,
): ComputingFailure => ({ source, message, reason: `formula error: ${message}`, from, to });

describe('editorMarks', () => {
  it('places a computing failure in text whose line breaks the editor counts as one', () => {
    const source = '1 +\r\n\t[Gear] * 2';
    expect(editorMarks('1 +\n\t[Gear] * 2', [], failure(source, 'Empty.', 6))).toEqual([
      { severity: 'error', message: 'Empty.', from: 5, to: 15, unfinished: false },
    ]);
  });

  it('says once what the text already shows', () => {
    const message = 'Unknown function: foo. Find it in the Reference tab.';
    expect(editorMarks('foo()', [], failure('foo()', message, 0))).toHaveLength(1);
  });

  it('leaves out the failure of another text', () => {
    expect(editorMarks('2', [], failure('1 + null', 'Empty.', 0))).toEqual([]);
  });
});

describe('marks while typing', () => {
  const type = (state: EditorState, insert: string) => {
    const at = state.selection.main.head;
    return state.update({
      changes: { from: at, insert },
      selection: { anchor: at + insert.length },
    }).state;
  };
  const paused = (state: EditorState) => state.update({ effects: typingPaused.of(null) }).state;
  const shown = (state: EditorState) =>
    shownMarks(state).map(({ from, to }) => state.sliceDoc(from, to));

  it('waits for a pause before marking the end of the text and the word at the cursor', () => {
    let state = EditorState.create({ extensions: formulaProblems });
    state = type(state, 'abs(');
    expect(shown(state)).toEqual([]);
    expect(shown(paused(state))).toEqual(['(']);
    state = type(paused(state), '[SpedKmh]');
    expect(shown(state)).toEqual([]);
    expect(shown(paused(state))).toEqual(['(', '[SpedKmh]']);
  });

  it('marks a finished name at once, and everything in a text that was not typed', () => {
    const state = type(EditorState.create({ extensions: formulaProblems }), 'foo(1) + 2');
    expect(shown(state)).toEqual(['foo']);
    expect(shown(EditorState.create({ doc: '1 +', extensions: formulaProblems }))).toEqual(['']);
  });

  it('follows the variables it is told about', () => {
    const start = EditorState.create({ doc: '[variable.a]', extensions: formulaProblems });
    expect(shown(start)).toEqual(['[variable.a]']);
    const told = start.update({
      effects: setProblemContext.of({ variables: ['a'], failure: null }),
    }).state;
    expect(shown(told)).toEqual([]);
  });
});
