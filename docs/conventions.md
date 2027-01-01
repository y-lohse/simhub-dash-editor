# Conventions

These are the rules PRs are reviewed against. Changing them takes a separate PR approved by the repo owner.

## Architecture
- `src/formula/` — NCalc formulas: reading, computing, SimHub's functions and inputs. Pure TypeScript: no DOM, no React, no canvas; depends on nothing else in `src/`.
- `src/model/` — dashboard types, import, export. Pure TypeScript: no DOM, no React, no canvas.
- `src/live/` — computes a dashboard's live state from test values and the time (bindings, variables, widgets, screens, blinking). Pure TypeScript: no DOM, no React, no canvas; the time comes in as an argument.
- `src/renderer/` — draws a model onto a canvas 2D context. May use the canvas and font APIs; no React.
- `src/app/` — React UI. The only place allowed to depend on all the others; it runs the clock and hands the live result to the renderer.
- Dependencies point one way: `app → renderer → model → formula` and `app → live → model → formula`. Never the reverse; `renderer` and `live` don't depend on each other.
- The model is lossless: properties and item types we don't understand are kept and written back unchanged.

## Code
- TypeScript strict. No `any`, no `as` casts and no `!` assertions unless a comment says why it is safe.
- Named exports only. Files `kebab-case.ts`; React components `PascalCase.tsx`.
- Small functions with plain data in and out. Prefer functions over classes unless state genuinely belongs together.
- No abstraction without at least two real uses in the codebase today. No options, flags or extension points for hypothetical future needs.
- Parameters and properties are required by default. Mark them optional (`?`) only when a real caller omits them.
- The same action uses the same shared component everywhere in the app: adding to a titled list is the “+” beside its title (`SectionHeader`, or `AddButton` alone in a row), resetting is `ResetButton`.
- Names use SimHub's terms where a SimHub concept is meant (`TextItem`, `BorderStyle`, `BaseWidth`), so code and format notes can be cross-read.

## Errors
- Problems in user files (malformed JSON, missing image, unknown item) are data, not exceptions: return them as warnings and render what can be rendered.
- Throw only for programmer errors (broken invariants).
- Never fail silently: anything not rendered or not understood is visible to the user (placeholder or warning).

## Tests
- Vitest, colocated as `*.test.ts`. Test behaviour through public functions, not internals.
- Geometry and layout maths get unit tests with hand-computed expectations.
- The repo owner's Revision Endurance (`fixtures/revision-endurance/`, kept byte-exact) is the real-world integration fixture. Tests never download anything and never skip for a missing fixture.
- Committed fixtures are authored by us and minimal, or are the repo owner's own dashboards. Never commit third-party dashboards.
- Keep text snapshots small enough to review by eye. Screen PNG baselines are allowed and reviewed visually.
- A bug fix comes with a test that fails without it.
- **Unit tests are the default.** A browser test (`e2e/`) is for one of two things:
  - The main flow of a feature, one test for each. A feature is something the user would name, such as "resizing items" or "the formula editor". An issue or a pull request is not a feature: most of them change one that exists.
  - What only a real browser can show, such as the focus, dropping files, or losing work on a reload, and that would do real harm if it broke.
- Edge cases, disabled states, variants of a key or an item type, undo steps and the written JSON are unit tests. Logic that is hard to reach from one moves out of the component.
- Before adding a browser test, extend or replace the one the feature has. A pull request that adds one says why a unit test cannot do it.
- On 1 January 2027 the suite had 76 browser tests besides the image comparisons. A pull request that raises the number says why.

## Authored visual fixtures
- `fixtures/regression/` holds settled behaviour: cases verified in SimHub, or assumed in `docs/format/` with a solid source. It is never loaded into SimHub.
- `fixtures/to-confirm/` holds only cases that need an owner screenshot. A case goes there only if all three hold:
  - the behaviour is SimHub-specific: not standard WPF behaviour, and not recorded in OpenDash's notes;
  - it matters for real dashboards;
  - there is genuine doubt: the editor's guess is less than about 90 % likely.
- Standard WPF behaviour with a cited source is recorded in `docs/format/` as **assumed** and gets no case.
- `fixtures/to-confirm/` is the only dashboard the owner loads into SimHub, and it may be nearly empty.
- A confirmed case moves from `to-confirm` to `regression` in one PR. That PR also marks the fact verified in `docs/format/`, citing the pull request or issue where the owner posted the screenshots. Screenshots are not committed.
- One screen per topic in each dashboard. A topic is split into a second screen only when it would overflow the 1280 × 720 screen; never add a "details" screen.
- A new case that needs confirming goes to its topic's screen in `to-confirm`. A case earns its place only by needing SimHub confirmation (`to-confirm`) or by showing settled SimHub behaviour (`regression`); renderer logic is covered by unit tests, not by fixture cases.

## Comments
- Comments are rare and low-level: they explain *why* a specific piece of code is the way it is, when the code cannot say it. They never restate *what* the code does.
- Comments never duplicate anything documented in a more permanent place (`docs/format/`, `docs/decisions/`, conventions). A short pointer to the doc is allowed only where the code would otherwise look wrong.
- No history, issue narration, commented-out code or "TODO" without an issue number.
- Doc comments on exported functions only when the name and types don't already say it all.

## Documentation
- `README.md` — what the project is and how to run it. Nothing else.
- `docs/conventions.md`, `docs/review.md`, `AGENTS.md` — how we work.
- `docs/decisions/` — one short record per decision that sets a precedent: context, decision, rejected alternatives.
- `docs/format/` — SimHub format knowledge, each fact marked **verified** (with how) or **assumed**.
- Issues and PRs hold plans and progress; docs do not.

## Dependencies
- Prefer an established, maintained library over our own code for common or substantial problems (zip handling, UI components, state management, colour maths…). Bundle size is not a concern.
- One library per concern: no two UI kits, state managers or zip libraries side by side.
- New dependencies are listed in the PR description with a one-line reason.
- Never copy code from other projects. Use them as references or as dependencies.

## Git
- Branch `issue-<n>-<slug>`; PR title is the issue title; description says `Closes #<n>`.
- Commit subjects are imperative and under 72 characters. Review fixes are added as new commits; never rewrite a pushed branch.
- PRs are squash-merged: each PR becomes one commit on `main`, titled with the PR title.
