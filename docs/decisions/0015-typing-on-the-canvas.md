# 0015 — Typing in a text on the canvas

**Context.** A text is typed where it is drawn (#174), on a canvas, which has no caret, selection, composition or clipboard of its own.

**Decision.**

- **A `textarea` lies over the item,** and the canvas draws the screen with that item's `Text` empty. `src/renderer/edited-text.ts` says where the field goes, from the layout the text is drawn with; the outline's matrix and the zoom turn and scale it as one CSS transform.
- **Each change is written at once,** all changes of one session as one gesture (0007), so nothing has to be committed when the session ends, and an edit that creates an item can pass its own gesture.
- **Zooming and panning keep the session,** and the field follows the item. A press anywhere else ends it and does what it always does.
- **Entering selects the whole text,** so that typing replaces it.
- **Line breaks are the browser's where a text wraps,** and equal-width characters are only spaced evenly in the field: the first and last of a row are where they are drawn.

**Rejected.**

- An editor drawn on the canvas: caret, selection, input methods and the clipboard would all be ours.
- `contenteditable` with a box per character: exact for equal-width characters, at the price of handling the browser's editing of that markup.
- Writing when the field is left, as the panel's fields do: the screen or the dashboard can go away first.
