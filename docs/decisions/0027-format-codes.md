# 0027 — The format code of a formula

**Context.** SimHub applies a binding's `FormatString` to text settings only. The evaluator accepts codes that write nothing about the value (`mm\:ss` on a number writes `mm:ss`) and ignores a code on a text.

**Decision.**

- **A plain field beside the formula text**, for text settings only, written as it is typed. Its problem stands under it, so the text never changes height (0018).
- **A problem is only what the evaluator rejects** (`src/formula/format-fit.ts`). A code without effect, such as any code on a text, is not reported: the owner did not want it, and it would come and go with the live value.
- **A JavaScript formula's code, like that of an unknown interpreter, is shown and cannot be changed.** The formula is kept exactly as it is (0004), and the editor cannot show what a code does to a result it does not compute.

**Rejected.**

- A menu of ready-made codes: it hides what else can be written.
- Editing the code of a JavaScript formula: nothing would check or show it.
- A message for a code without effect: see above. It was there at first.
