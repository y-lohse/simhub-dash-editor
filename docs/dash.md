# Reading dashboards with `dash`

[Install from a clone](../README.md#command-line). A dashboard is a folder or a `.simhubdash` file. Quote paths and names with spaces. The editor can stay open. No command changes dashboard files or contacts a server.

Use `dash <command> --help` for an example. Add `--json` for data instead of text. Diagnostics go to stderr. Failure exits nonzero; `check` still prints findings when it finds errors.

## `dash show <dashboard> [--widget FILE] [--screen NAME|INDEX] [--item NAME|PATH]`

Start with the inventory. Select a screen for a tree of items with `[left,top,width,height]` and `fx:` settings. Select an item for its settings, defaults and bindings. `--widget` takes a file name including `.djson`. Screens and paths count from zero, in file order. `0.1` is the second child of the first item. Paths take precedence over names. If names repeat, use one of the paths listed in the error.

```sh
dash show "fixtures/revision-endurance/Revision Endurance" --screen Main --item 0.1
```

## `dash reference [words…]`

Without words, read the whole grouped overview. `?` marks optional arguments, `...` repeatable ones, and `*` settings that take formulas. Input types are assumed; games and plugins may supply others. Search for details, for example `dash reference round` or `dash reference TextItem FontWeight`.

## `dash try <dashboard> <formula> [--set NAME=VALUE,…]…`

```sh
dash try "fixtures/revision-endurance/Revision Endurance" "[variable.EstimatedRemainingLaps]" --set TotalLaps=50 --set CurrentLap=1,20,45
```

This prints `49`, `30`, `5` on separate lines. JSON returns an array of display strings. Lists are paired by position and must have equal lengths; single values apply to every row. Use input names without brackets, `true` or `false`, decimal points, `m:ss.fff` for durations and `YYYY-MM-DD HH:mm:ss` for dates. Commas separate values, including in text. Use `--` before positional arguments starting with a minus sign.

Each row is an independent first driving frame at 0 ms, not a time series. The dashboard computes its variables anew. Unset inputs start as in the editor. There is no earlier sample for functions such as `changed`; the local date and time are sampled once per invocation. Random results may differ. Use NCalc, not JavaScript.

## `dash check <dashboard>`

Checks written screens and widgets, including unused widgets. Errors come before warnings and notes. Locations identify the file, screen, item path, name and setting where applicable. Partial and total overflow are notes: a formula may move the item. Missing resources, unsupported features and import warnings need review. A clean static check does not predict every live value or verify SimHub behaviour. JSON returns an array, empty for `No findings.`

## `dash render <dashboard> [--screen NAME|INDEX] [--widget FILE] [--item NAME|PATH] [--live] [--game-state driving|inPits|idle] [--set NAME=VALUE]… [--out DIR]`

```sh
dash render fixtures/to-confirm.simhubdash --screen 0 --out "Shadow pictures"
dash render "fixtures/revision-endurance/Revision Endurance" --screen Main --item gear --live --set Gear=4 --out "Gear pictures"
```

By default draw all screens as written. `--live`, `--game-state` or `--set` draws one first frame of the main dashboard at 0 ms, driving unless specified. The dashboard chooses the screen unless pinned with `--screen`. Give one value per input; the leaderboard is empty. Inspect stderr for live formula problems even if a PNG was produced. Widget files can be drawn separately as written. For an item choose one screen; the crop includes 32 pixels around its outline, clipped at the screen edges.

The command prints absolute PNG paths, one per line or a JSON array. Use a fresh output directory outside the dashboard (default `render-output` in the current directory). Existing files are never overwritten. Rendering tries installed Google Chrome, then Playwright Chromium. If neither is available, install Chrome or run `npx playwright install chromium` from the clone.
