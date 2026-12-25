// One use of the colour picker on the formula editor's text: what it writes is one step of the
// text's undo and of the app's, and taking it back leaves neither.
import { isolateHistory } from '@codemirror/commands';
import { Annotation, Transaction } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { useMemo, useRef, useState } from 'react';
import { readColorText } from '../formula/color-text';
import { recoloured } from '../formula/colour-literals';
import { formatColor } from '../model/color';
import type { Gesture } from './history';

/** A change made by the picker; one that `continues` joins the step before it. */
export const pickStep = Annotation.define<{ gesture: Gesture; continues: boolean }>();

export interface PickTarget {
  /** The offsets the picker writes over: inside the quotes, or where a colour is inserted. */
  readonly from: number;
  readonly to: number;
  /** What stands between the quotes; null to insert a colour. */
  readonly written: string | null;
  /** Where on the page the picker opens. */
  readonly anchor: DOMRect;
}

export interface OpenPicker {
  readonly open: (editor: EditorView, target: PickTarget) => void;
  /** Whether the picker is writing at this offset. */
  readonly isOpenAt: (from: number) => boolean;
}

/** Keeps what the editor holds now, and gives how to go back to it. */
export type Snapshot = (editor: EditorView) => (gesture: Gesture) => void;

interface Session extends PickTarget {
  readonly editor: EditorView;
  readonly gesture: Gesture;
  readonly time: number;
  readonly restore: (gesture: Gesture) => void;
  readonly textBefore: string;
  /** The end of what was written. */
  end: number;
  wrote: boolean;
}

export interface ShownPicker {
  readonly anchor: DOMRect;
  /** `#AARRGGBB`. */
  readonly color: string;
}

/** A new colour starts here. */
const NEW_COLOUR = '#FFFFFF';

export function useColourPicking(snapshot: Snapshot) {
  const session = useRef<Session | null>(null);
  const take = useRef(snapshot);
  const [shown, setShown] = useState<ShownPicker | null>(null);

  const actions = useMemo(() => {
    const drop = () => {
      session.current = null;
      setShown(null);
    };
    return {
      /** Closes the picker and writes nothing more: the text is no longer the one picked for. */
      drop,
      open: (editor: EditorView, target: PickTarget) => {
        const color = readColorText(target.written ?? NEW_COLOUR);
        if (color === null) return;
        session.current = {
          ...target,
          editor,
          gesture: Symbol(),
          time: Date.now(),
          restore: take.current(editor),
          textBefore: editor.state.doc.toString(),
          end: target.to,
          wrote: false,
        };
        setShown({ anchor: target.anchor, color: formatColor(color) });
      },
      isOpenAt: (from: number) => session.current?.from === from,
      pick: (picked: string) => {
        const current = session.current;
        const color = readColorText(picked);
        if (current === null || color === null) return;
        const { editor, from, written, gesture, wrote } = current;
        const insert =
          written === null ? `'${recoloured(NEW_COLOUR, color)}'` : recoloured(written, color);
        setShown({ anchor: current.anchor, color: picked });
        if (editor.state.sliceDoc(from, current.end) === insert) return;
        const end = current.end;
        current.end = from + insert.length;
        current.wrote = true;
        editor.dispatch({
          changes: { from, to: end, insert },
          ...(written === null && { selection: { anchor: current.end } }),
          annotations: [
            pickStep.of({ gesture, continues: wrote }),
            // The undo history joins changes made close in time; all of one use count as one time.
            Transaction.time.of(current.time),
            ...(wrote ? [] : [isolateHistory.of('before')]),
          ],
        });
      },
      /** `keep` is false to take back all that was picked. */
      end: (keep: boolean) => {
        const current = session.current;
        if (current === null) return;
        drop();
        const { editor, wrote, restore, gesture, textBefore } = current;
        if (!wrote) return;
        if (!keep || editor.state.doc.toString() === textBefore) restore(gesture);
        else editor.dispatch({ annotations: isolateHistory.of('after') });
      },
    };
  }, []);

  return { shown, ...actions };
}
