# Reading and changing dashboards with `simdash`

[Install from a clone](../README.md#command-line). A dashboard is a folder or a `.simhubdash` file. Quote paths and names with spaces. The editor can stay open. No command contacts a server.

Use `simdash <command> --help` for an example. Add `--json` for data instead of text. Diagnostics go to stderr. Failure exits nonzero; `check` still prints findings when it finds errors.

## `simdash run <dashboard> <file|-> [--dry-run] [--allow-errors] [--json]`

**Changes are saved by default.** Add `--dry-run` to preview without creating files, directories or backups. Remove it to apply the changes. No browser is needed. The destination’s parent must exist. If the editor has the dashboard open, focus it to load the disk version as one undo step. If both sides changed, choose which to keep in the editor.

### Backups and restoring by hand

Before replacing or deleting files, `simdash` saves their exact bytes in a ZIP. The path is printed as `Backup:` or returned in `backup` with `--json`. A preview, creation or edit with nothing to replace or delete has no backup (`null`). The last 20 backups across dashboards are kept under `simdash/backups` in `~/Library/Application Support` on macOS, `%LOCALAPPDATA%` on Windows or `$XDG_DATA_HOME` (default `~/.local/share`) on Linux.

1. Stop other writers, close the editor after resolving any unsaved changes, and make a separate copy of the current dashboard. Extract the backup outside the dashboard.
2. Check the destination in `restore.json`. For a folder, move aside files listed under `added` **before** restoring old names, including case-only renames. Check for later edits first. Copy the contents of `originals/` over the dashboard, keeping relative paths. For an archive, replace the `.simhubdash` with the one in `originals/`.
3. Reopen the dashboard. To undo a creation, move the new folder or archive aside instead.

Validation or backup failure leaves the dashboard alone. Files are checked again before saving and replaced individually. On POSIX systems, replacements and renames keep the original owner, group and read/write/execute permissions. The tool does not copy custom ACLs or extended attributes. New files require hard links. Avoid simultaneous saves: a change between the last read and replacement can still be lost. An interrupted folder save can leave a mix of versions. On a write error the command tries to roll back without overwriting newer edits. Inspect the files and reported backup before retrying.

### Batch format

Read a non-empty UTF-8 JSON array from a file, or from standard input with `-`. Changes run in order, and each selector sees the result of earlier changes. A refusal stops the batch with a one-based change number on stderr. No partial result is returned. `--allow-errors` permits errors in NCalc formulas only; it does not relax setting names, binding support, types, ranges or locks.

Save this as `changes.json` and run `simdash run "Race Dash" changes.json --dry-run --json`. The destination must not exist for `create`. For an existing dashboard, omit `create` and select screens in that dashboard.

```json
[
  {"op":"create","name":"Race Dash","width":1280,"height":720},
  {"op":"addScreen","name":"Pits"},
  {"op":"addVariable","name":"Speed","formula":"round([SpeedKmh], 0)"},
  {"op":"addItem","screen":"Main","kind":"TextItem","name":"Speed readout","left":40,"top":80},
  {"op":"set","item":"Speed readout","setting":"Text","formula":"[variable.Speed]"},
  {"op":"align","items":["Speed readout"],"alignment":"centre"}
]
```

The result counts requested operations, including no-ops, and lists only findings introduced between the original and final dashboard. Renaming or reordering an item does not itself repeat its old findings. Use `check` for the whole report. JSON example: `{"dryRun":true,"changes":1,"operations":{"addScreen":1},"backup":null,"findings":[]}`. Each finding has the same fields as `check`. New edit warnings go to stderr. Findings are advisory; a formula explicitly allowed with `--allow-errors` can appear as an error finding without failing the run.

### Single item commands

These accept `--widget FILE`, `--screen NAME|INDEX`, `--dry-run`, `--allow-errors` and `--json`. They are shortcuts for the operations below. Each invocation starts from disk, not a previous preview.

```sh
simdash add Dash TextItem --name Speed --screen Main --dry-run
simdash set Dash Speed FontSize 64 --dry-run
simdash set Dash Speed Text '"km/h"' --dry-run
simdash set Dash Speed Text --formula '[SpeedKmh]' --dry-run
simdash move Dash Speed 40 80 --dry-run
simdash delete Dash Speed Gear --dry-run
```

`add <dashboard> <kind> [--name NAME]` adds an item. `set <dashboard> <item> <setting>` takes either a JSON value (quote strings as JSON) or `--formula EXPRESSION`. `move <dashboard> <item> <left> <top>` sets absolute `Left` and `Top` in the container as one change. Put options before `--` for negative positional values, e.g. `simdash move Dash Speed --dry-run -- -10 20`. `delete <dashboard> <item>...` takes one or more items.

### JSON operation fields

Each object requires `op`; **only** the listed fields are accepted. `?` means optional. Use JSON numbers for dimensions, coordinates and indices, booleans for switches, strings for names, paths, formulas and file names. All indices start at zero. Selectors:

- `widget?` selects a widget by filename including `.djson`, also one added earlier in the batch; omit for the main file. It is available on screen, item, variable and picture operations. `renameWidget`, `duplicateWidget` and `deleteWidget` require it.
- `screen?` selects a screen by name or index, default `0`. A numeric string first matches a name. Use a numeric index to disambiguate.
- `item` and `container` are strings: a dotted path such as `"0.1"` takes precedence over a name. A repeated name gives an error listing paths. `items` is a non-empty array of distinct selectors for siblings. Copying, ordering, grouping and deletion use file order, not argument order.

| `op` | Fields besides `op` | Meaning |
| --- | --- | --- |
| `create` | `name`, `width`, `height` | First operation on a missing destination. Whole dimensions 1–8192. Starts with Main. |
| `addScreen` | `widget?`, `name?` | Append a screen, automatically numbered if unnamed. |
| `renameScreen` | `widget?`, `screen?`, `name` | Rename the selected screen. |
| `duplicateScreen` | `widget?`, `screen?`, `name?` | Copy after the original, including independent guides. |
| `moveScreen` | `widget?`, `screen?`, `to` | Destination index after the move. |
| `deleteScreen` | `widget?`, `screen?` | Cannot delete the last screen of a file. |
| `setScreen` | `widget?`, `screen?`, `setting`, either `value` or `formula` | When and how a screen is shown. See below. |
| `setFile` | `widget?`, `setting`, `value` | A setting of the dashboard or of a widget file. See below. |
| `addWidget` | `name`, `width`, `height` | New widget file, named without `.djson`, with one empty screen called Main. |
| `renameWidget` | `widget`, `name` | New name without `.djson`. Updates references written as values; check warnings about formula references. |
| `duplicateWidget` | `widget`, `name?` | Copy with its pictures and guides; `Dial` becomes `Dial 2` if unnamed. |
| `deleteWidget` | `widget` | Deletes the file and its pictures. Items showing it stay, with a warning that counts them. |

All item operations accept `widget?`, `screen?` in addition to the following fields:

| `op` | Item fields | Meaning |
| --- | --- | --- |
| `addItem` | `kind`, `name?`, `container?`, `left?`, `top?`, `width?`, `height?` | Add at the front. Defaults: screen, (0,0), editor size and first free name. |
| `set` | `item`, `setting`, either `value` or `formula`, `format?`, `scale?` | See below. |
| `move` | `item`, `left`, `top` | Set both coordinates in the container. Locks and group layout can prevent movement. |
| `renameItem` | `item`, `name` | Rename even an unsupported item. |
| `duplicateItems` | `items` | Copy with free names and new identities. |
| `deleteItems` | `items` | Refuses locks, including locked descendants. |
| `group` | `items`, `kind?`, `name?` | Wrap in `GroupItem` (default) or `Layer`. |
| `ungroup` | `items` | Remove group or layer wrappers, keeping their children. |
| `itemsToWidget` | `items`, `name` | Move the items into a new widget file, shown by one item in their place. Names, places and pictures are kept, and variables they read are passed. Warnings say what may look or compute differently. |
| `order` | `items`, `order` | `front`, `forward`, `backward` or `back`. |
| `align` | `items`, `alignment` | `left`, `centre`, `right`, `top`, `middle` or `bottom`. One item aligns to its container. |
| `distribute` | `items`, `direction` | `horizontally` or `vertically`; at least three drawn items. |

Kinds: `TextItem`, `RectangleItem`, `EllipseItem`, `ImageItem`, `GradientItem`, `LinearGaugeItem`, `ArcGaugeItem`, `ButtonItem`, `WidgetItem`, `GroupItem`, `Layer`. Empty groups and layers are added on the screen without `container` or box fields; set applicable coordinates afterwards. New text defaults to the first offered bundled font or Segoe UI. An explicit width or height disables automatic sizing for a new widget. Layout uses the written screen, not a live frame.

### Screens and files

`setScreen` takes one setting at a time, named as `simdash show` prints it. `simdash reference Screen` and `simdash reference File` list them with their types.

| Setting | Value | Meaning |
| --- | --- | --- |
| `InGameScreen`, `PitScreen`, `IdleScreen` | boolean | Show the screen while driving, in the pits, or with no game running. A new screen has all three. |
| `ScreenEnabledExpression` | `formula` | The screen can be shown only while this is true. |
| `Kind` | `normal`, `overlay`, `background`, `foreground` | Changing it detaches the screen from those using it, and a warning names them. |
| `OverlayTriggerExpression` | `formula` | Shows an overlay while true. An overlay without one is always shown. |
| `OverlayMinDuration`, `OverlayMaxDuration` | whole number from 0 | Shortest and longest time an overlay stays, assumed to be seconds. 0 is no limit. |
| `AllowOverlays` | boolean | Whether overlays may cover the screen. |
| `BackgroundScreen`, `ForegroundScreen` | name or index, `null` for none | The screen of that kind drawn under or over this one. Set its `Kind` first. |
| `BackgroundColor`, `Background` | colour; picture name, `""` for none | The screen's own background. Not drawn while it has a background screen. |
| `RenderingSkip`, `MinimumRefreshIntervalMS` | number from 0, the first one whole | Limits of the update rate. |

`formula` takes NCalc text, or `null` to remove it. As in the editor, a setting that does nothing on a screen of that kind is refused: set `Kind` first. Roles and `ScreenEnabledExpression` of a widget act only when the item showing it has `EnableScreenRolesAndActivation` on; otherwise they are saved with a warning.

`setFile` takes `Title`, `Author`, `Description`, `Width`, `Height` and `BackgroundColor`. `Title` renames no file, and a widget has none: use `renameWidget`.

```json
[
  {"op":"addScreen","name":"Low fuel"},
  {"op":"setScreen","screen":"Low fuel","setting":"Kind","value":"overlay"},
  {"op":"setScreen","screen":"Low fuel","setting":"OverlayTriggerExpression","formula":"[Fuel] < 5"},
  {"op":"setFile","setting":"Author","value":"Sam"},
  {"op":"addWidget","name":"Dial","width":200,"height":200},
  {"op":"addItem","kind":"WidgetItem","name":"Left dial"},
  {"op":"set","item":"Left dial","setting":"FileName","value":"Dial.djson"}
]
```

### Values and formulas

Use `simdash reference TextItem FontSize` or another kind and key for types, options and bounds. Use the exact setting name, including sub-objects such as `TextPadding.PaddingLeft`. A `value` edit preserves an existing formula. `set` and `move` warn on stderr when a formula still controls the live value, including in a dry run. To use fixed text, first remove the binding with `{"op":"set","item":"Speed","setting":"Text","formula":null}`, then set `value`. `formula` takes NCalc text or `null` to remove the binding. `format` is a string for text formulas only. `scale` is for colour formulas only: give `null` to remove the scale or an object with any of `StartColor`, `StartColorValue`, `EnableMiddleColor`, `MiddleColor`, `MiddleColorValue`, `EndColor`, `EndColorValue`. Use `#AARRGGBB` for scale colours, a boolean for the switch and numbers for the thresholds. A new scale defaults to blue–red over 0–100.

Examples for items already present, not a single batch to apply to the empty dashboard:

```json
[
  {"op":"set","item":"0.1","setting":"BorderStyle.BorderTop","value":2},
  {"op":"set","item":"Speed","setting":"TextColor","value":"#FFAA00"},
  {"op":"set","item":"Speed","setting":"Text","formula":"[SpeedKmh]","format":"0.0"},
  {"op":"set","item":"Speed","setting":"TextColor","formula":"[Rpms]","scale":{"EndColorValue":8000}},
  {"op":"set","item":"Speed","setting":"Left","formula":null},
  {"op":"set","item":"Logo","setting":"Image","value":"flag"},
  {"op":"set","item":"Dial","setting":"FileName","value":"Dial.djson"},
  {"op":"set","item":"Dial","setting":"InitialScreenIndex","value":0},
  {"op":"set","item":"Dial","setting":"Variables.Speed","formula":"[SpeedKmh]"},
  {"op":"set","item":"Button","setting":"SimulatedKeyV2","value":{"KeyCode":65,"Ctrl":true}},
  {"op":"set","item":"Gradient","setting":"Color","value":{"direction":"Top to bottom","stops":[{"color":"#112233","offset":0},{"color":"#ABCDEF","offset":1}]}}
]
```

- Colours accept six or eight hex digits (alpha first), with or without `#`. Choices take their stored values, e.g. `"Bold"` or `1`, not translated labels.
- Picture fields take a picture name; `""` or `"None"` clears it. Widgets take a file name, an existing screen index, or a received variable under `Variables.NAME` (formula only).
- `SimulatedKeyV2` also accepts `none`, `simhub`, `input`, `role` or `key`. A recorded key has integer `KeyCode` and optional boolean `Ctrl`, `Shift`, `Alt`, `Win`.
- A gradient takes `direction` or `stops` or both. Directions: `Left to right`, `Right to left`, `Top to bottom`, `Bottom to top`, `Diagonal down`, `Diagonal up`. Give at least two stops with `color` and `offset` from 0 to 1.

### Variables and resources

| `op` | Fields besides `op` | Meaning |
| --- | --- | --- |
| `addVariable` | `widget?`, `name?`, `formula?`, `flags?` | Add with a free name if omitted. |
| `changeVariable` | `widget?`, `variable`, `name?`, `formula?`, `flags?` | Change at least one field. Renaming also updates reads. |
| `moveVariable` | `widget?`, `variable`, `to` | Destination index. |
| `deleteVariable` | `widget?`, `variable` | Remove by name or index. |
| `addFont` | `file` | Bundle a readable TrueType file. |
| `addPicture` | `widget?`, `file`, `name?` | PNG, JPG or SVG. Defaults to a free name based on the filename. |
| `renamePicture` | `widget?`, `picture`, `name` | Current and desired picture names. Select a widget to resolve an ambiguous name. |

`variable` takes a case-insensitive name or numeric index. `flags` is an object of booleans: `EvaluateOnlyOnce`, `EvaluateBeforeScreenRoles`, `OverrideWithParentDashboardVariableWhenAvailable`. Example: `{"op":"changeVariable","variable":"Speed","flags":{"EvaluateOnlyOnce":true}}`.

Resource paths must be relative to and resolve inside the JSON file's directory (standard input: current working directory). Use local files, e.g. `{"op":"addFont","file":"assets/Display.ttf"}` or `{"op":"addPicture","file":"assets/flag.png"}`. The tool reads picture headers without a browser decode. Picture renaming updates written references and matching string literals in NCalc image bindings and variable formulas. Check dynamic names and any warnings about formulas it cannot rewrite.

## `simdash show <dashboard> [--widget FILE] [--screen NAME|INDEX] [--item NAME|PATH]`

The inventory shows the file's settings, each screen's kind or roles, its formulas and those of its settings that differ from a new screen's, variables and their formulas, pictures and distinct font families. A widget overview omits the widget list. Select a screen for a tree of items with `[left,top,width,height]` and `fx:` settings. Select an item for its settings, defaults and bindings. `--widget` takes a file name including `.djson`. Screens and paths count from zero, in file order. `0.1` is the second child of the first item. Paths take precedence over names. If names repeat, use one of the paths listed in the error.

```sh
simdash show "fixtures/revision-endurance/Revision Endurance" --screen Main --item 0.1
```

## `simdash reference [words…]`

Without words, read the whole grouped overview. `?` marks optional arguments, `...` repeatable ones, and `*` settings that take formulas. Input types are assumed; games and plugins may supply others. Search for details, for example `simdash reference round` or `simdash reference TextItem FontWeight`.

## `simdash try <dashboard> <formula> [--set NAME=VALUE,…]…`

```sh
simdash try "fixtures/revision-endurance/Revision Endurance" "[variable.EstimatedRemainingLaps]" --set TotalLaps=50 --set CurrentLap=1,20,45
```

This prints `49`, `30`, `5` on separate lines. JSON returns an array of display strings. In a sweep, an error occupies its own row; later rows still run and the command exits 1 if any row failed. Lists are paired by position and must have equal lengths; single values apply to every row. Use input names without brackets, `true` or `false`, decimal points, `m:ss.fff` for durations and `YYYY-MM-DD HH:mm:ss` for dates. Commas separate values, including in text. Use `--` before positional arguments starting with a minus sign.

Each row is an independent first driving frame at 0 ms, not a time series. The dashboard computes its variables anew. Unset inputs start as in the editor. Both `try` and `render` use the editor’s six default cars. A `--set` name that nothing reads, and an unknown input in `--set` or in the tried formula, give a warning on stderr, not an error; `simdash check` lists the unknown inputs of the dashboard itself. Check suggested spellings before assuming a game or plugin provides an input. There is no earlier sample for functions such as `changed`; the local date and time are sampled once per invocation. Random results may differ. Use NCalc, not JavaScript.

## `simdash check <dashboard>`

Checks written screens and widgets, including unused widgets. Errors come before warnings and notes. Locations identify the file, screen, item path, name and setting where applicable. Unbundled [Windows 11 desktop font families](https://learn.microsoft.com/en-us/typography/fonts/windows_11_font_list) such as Segoe UI and Arial receive a note. This uses the base list, not optional packs or a scan of installed fonts. An input the editor does not know gets one note, at its first use: a game or plugin may provide it. Partial and total overflow are notes: a formula may move the item. Missing resources, unsupported features and import warnings need review. A clean static check does not predict every live value or verify SimHub behaviour. JSON returns an array, empty for `No findings.`

## `simdash render <dashboard> [--screen NAME|INDEX] [--widget FILE] [--item NAME|PATH] [--live] [--game-state driving|inPits|idle] [--set NAME=VALUE]… [--out DIR]`

```sh
simdash render fixtures/to-confirm.simhubdash --screen 0 --out "Shadow pictures"
simdash render "fixtures/revision-endurance/Revision Endurance" --screen Main --item gear --live --set Gear=4 --out "Gear pictures"
```

By default draw all screens as written. `--live`, `--game-state` or `--set` draws one first frame of the main dashboard at 0 ms, driving unless specified. The dashboard chooses the screen unless pinned with `--screen`. Give one value per input. Live frames use the editor’s default leaderboard. Inspect stderr for live formula problems even if a PNG was produced. Widget files can be drawn separately as written. For an item choose one screen; the crop includes 32 pixels around its outline, clipped at the screen edges.

The command prints absolute PNG paths, one per line or a JSON array. Use an output directory outside the dashboard (default `render-output` in the current directory). A new PNG replaces an existing PNG of the same name. Rendering tries installed Google Chrome, then Playwright Chromium. If neither is available, install Chrome or run `npx playwright install chromium` from the clone.
