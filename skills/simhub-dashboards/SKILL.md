---
name: simhub-dashboards
description: Build, modify and visually check SimHub Dash Studio dashboards with simdash. Use for .simhubdash archives, dashboard folders, widgets, layouts and NCalc telemetry bindings.
---

# Build for the driver's next decision

Check `simdash --help` in the agent's shell. If missing, stop and follow the
[CLI installation](https://github.com/y-lohse/simhub-dash-editor#command-line).
Use the [command and batch manual](https://github.com/y-lohse/simhub-dash-editor/blob/main/docs/simdash.md)
for exact fields, selectors and recovery. Don't edit dashboard JSON by hand.

Ask only what's missing: which file to change or where to make a copy, display
resolution and physical size, game and car, units and thresholds, and what the
driver must see at a glance. What changes in the pits or out of game? Which
existing screens, controls and assets must stay intact?

## Work in this order

1. **Look.** For an existing dashboard inspect the inventory, relevant screen
   trees, widget files and individual bindings. Record existing check findings
   and look at a live baseline. Names can repeat; paths change after reordering.
   For a new one, start with [scaffolding and a complete run file](references/scaffolding.md).
2. **Plan.** Name the change. Sketch the important states, boxes and draw order
   ([layout](references/layout.md)). Before the first formula of each job, read
   [reference.md](references/reference.md) **in full**, in chunks if necessary.
   If missing, rebuild and reinstall the skill; `simdash reference` prints it.
   Use [the formula walkthrough](references/formulas.md) to test each part on a copy.
3. **Change.** Put all operations in one JSON file named for the step. Preview
   with `--dry-run`, resolve warnings, then apply with one `simdash run`.
   It saves immediately. Rehearse corrections on a copy first so the real edit
   is one undo step. Don't race another writer or bypass locks.
4. **Check.** Run `simdash check` on the saved result. Compare with the baseline;
   investigate new findings and stderr, including unknown inputs and font fallback.
5. **Render live and open the PNGs.** Pick realistic inputs, both sides of each
   threshold, longest labels, and missing/zero cases. Test automatic selection
   without pinning a screen, then inspect other affected screens explicitly.
   Keep output outside the dashboard. Compare with the plan at display size:
   can the driver distinguish the states? Check clipping, contrast, overlap,
   alignment, wrong units and anything hidden by another item.
6. **Correct and repeat** check, render and visual inspection. A successful exit
   or PNG path is not a visual check. If you can't view images, request help;
   **never say it's done without looking at the pictures**.
7. **Report** the destination, changes, frames inspected, remaining assumptions
   and warnings. On refocus the open editor loads a disk change as one undo
   step; Undo takes it back. If both sides changed, let the user resolve the
   conflict. Give the printed ZIP backup path for replaced or deleted files.
   A new dashboard has no previous version; move it aside to undo creation.

For example, on the `Shift` scratch dashboard from scaffolding:

```sh
simdash show Shift
simdash show Shift --screen Main
simdash show Shift --screen Main --item Marker
simdash check Shift
simdash render Shift --live --set Gear=N --set MaxRpm=8000 --set Rpms=0 --out low
simdash render Shift --live --set Gear=3 --set MaxRpm=8000 --set Rpms=4000 --out mid
simdash render Shift --live --set Gear=6 --set MaxRpm=8000 --set Rpms=7200 --out high
```

## What you're changing

A `.simhubdash` is a packaged folder. The main `.djson` has screens, variables
and pictures. A `WidgetItem` displays a separate `.djson` with its own screens,
variables and pictures. Editing that file affects every instance. Pass an
instance-specific value through `Variables.NAME` on the parent item; check the
receiving variable's override flag. `run` can create, fill and place a widget
in one batch, or turn items already drawn into one.

**Assumed SimHub behaviour:** screen activation filters candidates. While the
game runs, look for a driving screen; with that mode available, a pit screen
takes precedence in the pits. Otherwise fall back to idle, then any eligible
screen. Each mode can remember its selection. Background, foreground and
triggered overlay screens are drawn with a page, not ordinary page choices.
New screens have all three roles: naming one “Pits” doesn't restrict it.
Set each role with `setScreen`.

**Which one to use:** a screen for another game state or page; an overlay for a
short alert on top of any page; a background screen for what several pages
share; `Visible` for a detail of one page; a widget for a part used more than
once. See [screens, overlays and widgets](references/scaffolding.md#screens-overlays-and-widgets).

**Verified in SimHub:** later items cover earlier ones. A `Layer` groups items
without a new origin. An absolute-layout `GroupItem` gives children a local
origin; stacking can control their positions instead. An ellipse's
`BackgroundColor` fills its rectangular box. Use `FillColor` for the oval and
`EllipseColor` for its stroke. Use a square box for a circle. A rectangle uses
`BackgroundColor`. Write `#AARRGGBB`, alpha **first** (`00` transparent,
`FF` opaque); `Opacity` is separate, 0–100.

Add `TextItem`, `RectangleItem`, `EllipseItem`, `ImageItem`, `GradientItem`,
`LinearGaugeItem`, `ArcGaugeItem`, `ButtonItem`, `WidgetItem`, `GroupItem` or
`Layer`. Other kinds (charts, maps, radar, legacy circular gauges, built-in
texts, URL images…) are preserved as opaque items, not components to recreate
or rely on in previews. Preserve unsupported bindings too. Write **NCalc, not
JavaScript**; the editor doesn't evaluate JavaScript.

## What to combine — one-page map

Think **game input → named quantity → decision → property**. Start from the
property's type and work backwards. These are editor capabilities; game input
types, availability, formula semantics and frame order in SimHub are **assumed**.

- **Speed, engine and controls:** pick explicit speed units or pair local speed
  with its unit. Gear is text. Combine RPM with car settings for shift cues;
  use pedal, boost, assist and energy readings for bars and status lights.
- **Fuel and stint:** distinguish quantity, percent, per-lap consumption and
  computed remaining laps/time. Compare range with race distance in like units.
- **Timing and race:** laps, splits, sectors, session clock, position and gaps.
  `PersistantTrackerPlugin` supplies historical laps and deltas. Distinguish
  durations from decimal seconds. Flags, pit state, limiter, spotter and game
  status gate alerts; some switches are integers, others booleans.
- **Car and surroundings:** wheel-specific pressures, temperatures, wear and
  dirt, brakes, damage, lights, weather, track position, orientation and forces.
  Use game, track, class and car identity to choose applicable limits.
- **Conditions and maths:** bracket input names, use `if` to guard division,
  `isnull` for missing data, `and`/`or` for combined warnings. Clamp with
  `min`/`max` using decimal bounds for fractions. `^` is XOR; use `pow` for powers.
  Turn RPM fraction into radians in a variable, then drive `Left` with `cos`
  and `Top` with `sin`. Compare the same fraction to a threshold for `FillColor`.
- **Text, time and colours:** convert durations with `timespantoseconds` or
  `secondstotimespan`. Round or `format` only for display. Shorten names, pad
  fields or change case. Return colour strings for discrete states; map a
  number through a two/three-colour gradient or a binding scale for a continuum.
- **Leaderboard:** select an overall row (one-based), check `driveravailable`,
  then query driver, class, gap or sector. For a table, a layer's `Repetitions`
  counts extra copies; `repeatindex` starts at 1. Compute row-dependent values
  in the repeated child, not a once-per-frame dashboard variable.
- **Dashboard context:** dimensions, active/root screen, RPM ticks and indirect
  input lookup (`prop`). Prefer named variables over `getvalue`/`setvalue`
  side effects. Hardware, files, downloads and actions in the catalogue aren't
  evidence that a preview can access the device or run the action.
- **Variables and time:** read `[variable.Angle]` after its definition. Within
  each phase, definitions run in list order; self or later reads can see the
  previous frame. `EvaluateBeforeScreenRoles` runs before screen choice; put
  its dependencies there too. Other variables follow selection, then bindings.
  `EvaluateOnlyOnce` isn't for changing telemetry. `changed`, trend functions,
  `blink`, timers and scrolling need a clock or history. Hidden items can skip
  bindings. `try` rows and live PNGs are independent first frames, not a time
  series. Check transitions in the live editor and confirm in SimHub.
- **Targets:** only starred settings for that item in the overview take formulas.
  Numbers drive geometry, gauge values, text size and opacity; booleans drive
  visibility or blinking; text drives labels or picture names. Target nested
  keys like `BorderStyle.BorderColor`. Font weight/style, alignment and wrapping
  take fixed choices. **A formula wins over a fixed value**, even after a move.
  To make a property static, set `formula` to `null` before setting `value`.

The input list isn't exhaustive. For game/plugin additions, find the exact name
in a working dashboard or ask the user for the name, units and sample values.
A successful simulation doesn't verify SimHub. Keep the **assumed** labels in
[the format notes](https://github.com/y-lohse/simhub-dash-editor/tree/main/docs/format);
ask for an in-game check where it matters. Never decompile SimHub.
