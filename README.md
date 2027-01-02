# simhub-dash-editor

A web tool to design, bind (NCalc) and test SimHub DashStudio dashboards, then export them as `.simhubdash`.

Try it: https://yannick-lohse.fr/simhub-dash-editor/ (deployed from `main` on every push).

Status: M1 (read-only rendering) and M2 (dynamic rendering) done; M3 (editing) is being planned. See [`docs/format/simhub-item-model.md`](docs/format/simhub-item-model.md) for the SimHub item and binding model the editor targets.

## Command line

From a clone with Node.js 22.13+, 24 or 26+:

```sh
npm ci
npm run simdash:install
simdash --help
simdash show "fixtures/revision-endurance/Revision Endurance" --screen Main
simdash render fixtures/to-confirm.simhubdash --out pictures
```

This builds `simdash` with Vite and links it into npm’s global bin directory. Keep the clone and rerun `npm run simdash:install` after updating it. For rendering, install Google Chrome or run `npx playwright install chromium`.

See the [command list](docs/simdash.md) for formulas, checks, live pictures and JSON output. Change commands save by default; use `--dry-run` to preview them.

## Dashboard skill for agents

Install `simdash` as above first. `npm run build:simdash` (also run by `simdash:install`) generates `references/reference.md` inside [the skill](skills/simhub-dashboards/SKILL.md). Copy the **whole** `skills/simhub-dashboards` folder, including that generated file, to one of these locations (create the parent directory if needed):

- Claude Code: `~/.claude/skills/simhub-dashboards/`
- Hermes: `~/.hermes/skills/simhub-dashboards/`

Start a new session with `simdash` on the agent’s PATH and access to a tool that can view PNGs. Ask it to use `simhub-dashboards` to build or change a dashboard. After updating the clone, rebuild and replace the installed skill folder too.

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
