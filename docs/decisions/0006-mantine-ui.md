# 0006 — Mantine for the app's UI

**Context.** The test-values panel (#91) is the app's first real UI: sliders, number fields, switches, text, duration and date fields, tabs. More panels follow (field of cars, hardware values, formula inspector, game state), and editing (M3) will need many more controls. Building and styling these by hand would be a lot of code that is not about dashboards, and the conventions prefer an established library for UI components.

**Decision.** The app's UI controls come from Mantine (`@mantine/core`, `@mantine/hooks`, and `@mantine/dates` with `dayjs` for date and time fields), at its current major. `MantineProvider` and Mantine's CSS are set up once in `src/app/main.tsx`. A control Mantine provides is never rebuilt by hand.

**Rejected.**
- MUI: comparable coverage, but a heavier styling system (Emotion) and Material look the editor doesn't need.
- Radix / shadcn + Tailwind: unstyled primitives plus copied component code and a CSS framework to set up; copying component code into the repo goes against "never copy code from other projects".
- Chakra UI: comparable, but fewer ready-made inputs (no date/time picker), so a second library or hand-built fields would follow.

**Consequences.** Only `src/app/` imports Mantine. `src/renderer/`, `src/live/`, `src/model/` and `src/formula/` never do: the dashboard canvas stays independent of the app's styling (see 0001). Mantine's global CSS applies to the app page, not to the render page used for screen baselines.
