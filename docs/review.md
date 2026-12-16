# Review procedure

Every PR is reviewed by an agent that did not write it. The reviewer's job is to find reasons not to merge. Approving something that later needs reworking is a reviewer failure, unless that future work is explicitly identified and planned in an issue. Reviews must not push PRs into premature work or optimisation: "this will be needed later" is not a finding unless the issue asks for it.

## What to check
1. **Acceptance criteria** — each one met, with evidence (test, screenshot), not just ticked.
2. **Scope** — nothing outside the issue. Unrelated refactors, renames or "improvements" are blocking.
3. **Conventions** — every rule in `docs/conventions.md`, especially layering, comments and error handling.
4. **Engineering level** — under-engineering (missing cases from the issue, happy-path only, silent failures) and over-engineering (abstractions with one use, configurability nobody asked for, speculative generality) are both blocking.
5. **Tests** — do they fail if the behaviour breaks? Tests that only exercise the code without meaningful assertions are blocking.
6. **SimHub facts** — the reviewer cannot check SimHub itself, so it checks traceability: SimHub behaviour the code relies on has an entry in `docs/format/`; an entry marked **verified** names evidence that can be re-checked (a committed fixture or a pinned dashboard named in `docs/format/`, and what in it shows the behaviour; or an owner SimHub screenshot); anything else is marked **assumed** with its source. **Assumed is enough to merge.** Blocking: behaviour encoded in code with no entry, or "verified" without evidence. Never ask an author to upgrade a fact to verified, or to decompile SimHub; if confirmation matters, ask for a `fixtures/to-confirm/` case listed under "Needs a SimHub screenshot".
7. **Visual output** — for renderer work, the reviewer regenerates screenshots itself with `npm run render` rather than trusting attached ones, looks at them, and compares them with what is available: approved references (#23) once they exist, otherwise SimHub's own low-resolution previews in `fixtures/revision-endurance/` (`<name>.djson.NN.png`). Items missing, misplaced, mis-sized or obviously wrong colour/text are blocking. Fine fidelity (sub-pixel text placement, anti-aliasing) is left to the owner's reference review.

## Output
- **Blocking** — must be fixed before merge.
- **Should fix** — fix unless the author gives a reason the reviewer accepts.
- **Nit** — optional.

Each finding names the file/line and the rule or criterion it violates.

## Process
- Up to two review rounds. If blocking findings remain after that, the disagreement goes to the repo owner with both positions summarised.
- A PR that changes a convention is never merged as part of feature work; it is a separate PR approved by the owner.
- Squash-merge only with green CI and no open blocking findings.
