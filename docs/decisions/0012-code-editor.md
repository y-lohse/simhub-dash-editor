# 0012 — CodeMirror for the formula editor

**Context.** Formulas run over many lines with tabs. Writing them needs colouring, matching parentheses, a text undo of its own and, in later issues, error underlines, suggestions and colour swatches inside the text.

**Decision.**

- **CodeMirror 6**, only its `state`, `view`, `commands`, `language` and `autocomplete` (for suggestions and the placeholders of an inserted function) packages, loaded when a formula is first opened.
- **The project's lexer colours the text** (`src/app/formula-tokens.ts`), parenthesis matching included, so the editor and the evaluator cannot read a formula differently. There is no CodeMirror grammar.
- **The text keeps the file's line breaks.** CodeMirror counts every break as `\n`, so each change is applied to the formula as written (`src/app/line-endings.ts`) instead of reading the whole text back.

**Rejected.**

- A plain text area: no colouring or decorations, and the later features would be built by hand.
- Monaco: far larger, made around its own language services and workers.
- A Lezer grammar for NCalc: a second description of the language next to the lexer and parser.
- Telling CodeMirror that lines break at `\n` only: every `\r` of an imported formula becomes a character in the text, and the cursor can stand after it.
