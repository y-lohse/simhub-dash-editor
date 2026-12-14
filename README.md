# simhub-dash-editor

A web tool to design, bind (NCalc) and test SimHub DashStudio dashboards, then export them as `.simhubdash`.

Status: early research. See [`docs/format/simhub-item-model.md`](docs/format/simhub-item-model.md) for the SimHub item and binding model the editor targets.

## Development

Requires Node.js 22.13+, 24 or 26+.

```sh
npm ci
npm run dev        # start the dev server
npm run build      # typecheck and build to dist/
npm test           # unit tests (Vitest)
npm run lint       # ESLint
npm run check      # typecheck, lint, format check and unit tests
npm run test:e2e   # Playwright smoke test (first run: npx playwright install chromium)
npm run format     # apply Prettier
npm run corpus     # download the real-dashboard test corpus (see scripts/corpus/README.md)
npm run render -- <.simhubdash or folder> [screen]  # PNG of each screen in render-output/
npm run fixture:package  # zip fixtures/feature-test into fixtures/feature-test.simhubdash
```
