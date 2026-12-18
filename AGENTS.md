# Agent brief

Read this file, `docs/conventions.md` and the issue in full before writing anything. Read `docs/review.md` if you are reviewing.

## Working on an issue
1. One issue, one branch, one PR. Branch: `issue-<number>-<short-slug>`.
2. Do exactly what the issue asks. If something adjacent looks wrong, note it in the PR description; do not fix it.
3. If the issue is ambiguous or contradicts the conventions: stop and ask in the issue rather than guess. A SimHub fact that isn't recorded is not a reason to stop: implement it as **assumed** (see "SimHub knowledge").
4. Run `npm run check` (typecheck, lint, format, tests) before pushing. CI must be green.
5. Open the PR with the template filled in: acceptance criteria ticked with evidence, screenshots for anything visual, deviations listed.

## Conventions are not negotiable inside a PR
If a convention gets in the way, follow it anyway and describe the problem in a comment on the issue. Changing a convention takes its own PR using the convention-change template (`gh pr create --template convention-change.md`), approved by the repo owner.

## SimHub knowledge
SimHub's format is undocumented. Facts live in `docs/format/` (start with `docs/format/simhub-item-model.md`), each marked verified or assumed, with a source. Code and comments never re-explain them.

- Read `docs/format/` first. Most questions are already answered there.
- Do not decompile SimHub or reverse-engineer its binaries. For a fact that isn't recorded, write down the most plausible behaviour (from `fixtures/revision-endurance/`, the pinned dashboards listed in `docs/format/`, WPF documentation or OpenDash's notes), mark it **assumed** with its source, and implement that.
- To get a fact confirmed, add a labelled case to its topic's screen of the to-confirm dashboard (`fixtures/to-confirm/`, see `docs/conventions.md`) and list it in the PR description under "Needs a SimHub screenshot". The owner checks those cases in SimHub in batches.
