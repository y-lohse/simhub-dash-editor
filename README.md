# simhub-dash-editor

A web tool to design, bind (NCalc) and test SimHub DashStudio dashboards, then export them as `.simhubdash`.

Try it: https://yannick-lohse.fr/simhub-dash-editor/ (deployed from `main` on every push).

Status: M1 (read-only rendering) and M2 (dynamic rendering) done; M3 (editing) is being planned. See [`docs/format/simhub-item-model.md`](docs/format/simhub-item-model.md) for the SimHub item and binding model the editor targets.

## Development

Requires Node.js 22.13+, 24 or 26+.

```sh
npm ci
npm run dev        # start the dev server
npm run build      # typecheck and build to dist/
npm test           # unit tests (Vitest)
npm run lint       # ESLint
npm run check      # typecheck, lint, format check and unit tests
npm run test:e2e   # Playwright browser tests (first run: npx playwright install chromium)
npm run format     # apply Prettier
npm run render -- <.simhubdash or folder> [screen]  # PNG of each screen in render-output/
npm run fixture:package  # rebuild fixtures/to-confirm.simhubdash; commit it with any fixtures/to-confirm change
```
