# To-confirm dashboard

A SimHub dashboard authored for this project, and the only one the owner loads into SimHub. It holds the cases whose SimHub behaviour still needs an owner screenshot: facts `docs/format/` marks **assumed**, new features, and the text cases first seen with a fallback font. Once a case is confirmed, it moves to `fixtures/regression/` in one PR, and `docs/format/` marks the fact verified. Rules: `docs/conventions.md`, "Authored visual fixtures".

Every screen covers one topic. Each case is labelled by a grey text item above it, naming the input (not the expected result). Static values only: no bindings, no blinking. Base size 1280 × 720.

## Files

- `to-confirm.djson`: the dashboard, with its `.metadata` sidecar.
- `to-confirm.djson.ressources`: a zip of three images:
  - `arrow.png`: 64 × 32, opaque, points right, red square top-left.
  - `ring.png`: 32 × 32, green ring on a transparent background.
  - `arrow72.png`: `arrow.png` with a 72 dpi `pHYs` chunk, so it is described as 85 × 42 (`docs/format/package.md`, "Images").
- `feature-widget.djson`: the widget used by the Widget screen, 240 × 120. It has two screens: `WIDGET 0` blue and `WIDGET 1` orange, both with a yellow square top-left.
- `_SHFonts/TurretRoad-Regular.ttf`, `_SHFonts/TurretRoad-Medium.ttf`: the bundled font (family `Turret Road`), under the SIL Open Font License in `OFL.txt`. Every label and most texts use it.

The JSON is indented for diffs; SimHub reads it like its own compact files. Edit it by hand, keeping each case inside its grid cell.

## Screens

| Screen | Cases | Open question |
|---|---|---|
| Text alignment and padding | `HorizontalAlignment` 0–2 with `VerticalAlignment` 1, `VerticalAlignment` 0–2 with `HorizontalAlignment` 1, `TextPadding` on each side and all four, box smaller than its text, text with `BorderStyle` | Placement with the real font's line metrics |
| Text fonts and wrapping | Bundled font with no weight, `Medium`, `Bold`, `Thin`, `Italic`; sizes 12/20/48; half-alpha `TextColor`; `\r\n` in `Text`; long text without `TextWrapping`, with `TextWrapping` 2, centred, overflowing the box | Bundled font never seen drawn; faces it lacks; lines below the box |
| Monospaced text | Proportional reference, `UseMonospacedText` with `CharWidth`/`SpecialCharsWidth`, explicit `SpecialChars`, alignments, cells narrower than glyphs, letters, padding | Cells with the real font |
| Rectangle and Ellipse | Translucent `EllipseColor` over the fill, `Opacity` 50 with a stroke, `EllipseThickness` 70 and 130 on a 120 box, 70 on a 240 × 60 box, −12, `EllipseColor`/`EllipseThickness`/`FillColor` left out, `Rotation` 30 on a 240 × 60 box | Stroke geometry, missing keys, whole-item opacity |
| Images | `arrow72` with `AutoSize` and scale 2; `AutoSize` with a written 120 × 120 box (grey outline) and `Rotation` 90 | Described size vs pixels; rotation centre of an `AutoSize` image |
| Linear gauge | `Maximum` equal to `Minimum`, `Steps` with `GaugeAlignment` 1 and 2, `GaugeImage` (`arrow` at 50 % from either end and vertical, `ring` over the gauge colour, `arrow` with `Steps`), `Opacity` 50, `BorderStyle` with radii, a one-sided border of 40, an inverted range with `Steps` | Every case is assumed |
| Widget | `AutoSize` false with a 160 × 200 box (grey outline; narrower and taller than the widget) | Placement for another box size |

## Encodings that are not certain

Every `$type`, key and value encoding is copied from real SimHub files or from cases already confirmed in `fixtures/regression/`. `PrepareRepetitions` is the exception: it is written on repeating layers (OpenDash `serialize.ts`), and what it does is not known. A wrong encoding is ignored by SimHub without an error, so if a case looks like its default in a screenshot, the encoding may be the cause.

## Loading it in SimHub

1. Build the package: `npm run fixture:package` writes `fixtures/to-confirm.simhubdash`.
2. On the SimHub machine, double-click the file to import it with SimHub's importer. It is listed as **To confirm**, probably without a preview image: it has no `.djson.png` thumbnail or `.NN.png` screen previews. That is not an import failure.
3. Restart SimHub, so the bundled Turret Road font is drawn (SimHub only reads new fonts at start-up). Check that the labels are in Turret Road, not a default sans, before taking screenshots.
4. Open it in Dash Studio and report on the pull request whether it loaded without errors.

## Capturing the screenshots

- One image per screen, at the full base resolution of 1280 × 720 (no scaling, no window frame).
- Name each file `NN <Screen>` (the screen names are in the table above, and in the title at the top of each screen). Add them to `fixtures/simhub-screenshots/` in a new folder per batch (e.g. `to-confirm-2027-01/`), so they don't collide with the first batch.
