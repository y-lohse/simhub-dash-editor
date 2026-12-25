# 0018 — Formula problems in the text

**Context.** Errors and hints are underlined in the formula editor. Most of what is being typed is incomplete for a moment, and the editor's height is small.

**Decision.**

- **A mark waits for a pause in typing** (600 ms) when it is at the cursor or says that something is still missing (an open parenthesis, quote or bracket, a value at the end). Other marks show at once. Opening a formula is not typing.
- **The marks are also written out** beside the text, under the result and reference, so that the text never changes height while it is typed. The list is reachable by keyboard and announced to screen readers; errors and hints differ by their underline and by name, not only by colour.
- **One check marks the text** (`src/formula/check-formula.ts`), with the evaluator's lexer and parser and the messages the problem list uses. Computing failures come from the live computation.

**Rejected.**

- Leaving only the word at the cursor unmarked: an open parenthesis earlier in the line would still flash on every key.
- `@codemirror/lint`: another package for a panel and gutter we don't use; decorations and a tooltip from the packages of 0012 do it.
- The list under the text: each new problem moved the line being typed.
