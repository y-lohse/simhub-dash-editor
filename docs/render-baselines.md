# Screen render baselines

Playwright compares our current renders with the committed PNGs in
`e2e/render-baselines.spec.ts-snapshots/`. The suite captures each screen's
canvas at its base resolution using the same render page as `npm run render`.
The baselines capture the editor’s output, not pixel comparisons with SimHub.

`e2e/revision-endurance-live.spec.ts` does the same for Revision Endurance
computed live: the render page computes one frame from the fixed test values,
clock and `rand` of `e2e/revision-endurance-live.ts`, then draws it. Those tests
also expect the frame's formula problems to be exactly the listed ones.

Playwright counted no differences at threshold zero in five Linux runs per
screen, so we allow no above-threshold pixels and use a `0.01` color threshold
only for tiny anti-aliasing variation.

## Check or update on Linux

Agents use Linux (prefer the same Ubuntu version as CI) and the Chromium build
pinned by Playwright. No npm commands are needed on the SimHub machine.

```sh
npm ci
npx playwright install --with-deps chromium
npm run test:e2e -- e2e/render-baselines.spec.ts
```

If a PR intentionally changes the render, regenerate the affected PNGs with:

```sh
npm run test:e2e -- e2e/render-baselines.spec.ts --update-snapshots=changed
```

Commit the changed PNGs and explain each intended visual difference in the PR.
Remove obsolete PNGs if a fixture screen is renamed or removed. If a render
change is not expected to alter any fixture pixels, state that in the PR.
Reviewers compare the old and new PNGs by eye in the PR diff. For a new baseline,
compare it side by side with the matching owner SimHub screenshot where one
exists; the SimHub image is a visual reference only.

CI checks the baselines without updating them. When a comparison fails, download
`playwright-test-results` from the failed run for the expected, actual and diff
PNGs. `npm run render` is still available for manual inspection.
