import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { coloursField } from './code-colours';
import { typingPaused } from './code-problems';

const field = coloursField(true);

/** A text in an editor, with the cursor at `|`. */
function editor(marked: string) {
  let state = EditorState.create({
    doc: marked.replace('|', ''),
    selection: { anchor: marked.indexOf('|') },
    extensions: [field],
  });
  const shown = () => state.field(field).literals.map((one) => one.written);
  return {
    shown,
    type(insert: string) {
      for (const character of insert) {
        const { head } = state.selection.main;
        state = state.update({
          changes: { from: head, insert: character },
          selection: { anchor: head + 1 },
          userEvent: 'input.type',
        }).state;
      }
      return shown();
    },
    pause() {
      state = state.update({ effects: typingPaused.of(null) }).state;
      return shown();
    },
  };
}

describe('the swatches while a colour is typed', () => {
  it('a new one waits for a pause', () => {
    const text = editor("if(true, '|', '#000')");
    expect(text.type('#abc')).toEqual(['#000']);
    expect(text.pause()).toEqual(['#abc', '#000']);
  });

  it('one already there stays, with its last colour, until a pause', () => {
    const text = editor("'#abc|'");
    expect(text.type('d')).toEqual(['#abcd']);
    expect(text.type('e')).toEqual(['#abcd']);
    expect(text.type('f')).toEqual(['#abcdef']);
    expect(text.type('0')).toEqual(['#abcdef']);
    expect(text.pause()).toEqual([]);
  });

  it('a text closed by typing its quote has one at once', () => {
    expect(editor('|').type("'#abc'")).toEqual(['#abc']);
  });

  it('typing before a colour keeps its swatch', () => {
    expect(editor("|'#abc'").type('  ')).toEqual(['#abc']);
  });
});
