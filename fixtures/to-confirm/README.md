# To-confirm dashboard

A SimHub dashboard authored for this project, and the only one the owner loads into SimHub. It holds the cases whose SimHub behaviour still needs an owner screenshot: facts `docs/format/` marks **assumed**, new features, and the text cases first seen with a fallback font. Once a case is confirmed, it moves to `fixtures/regression/` in one PR, and `docs/format/` marks the fact verified. Rules: `docs/conventions.md`, "Authored visual fixtures".

Every screen covers one topic. Each case is labelled by a grey text item above it, naming the input (not the expected result). Static values only: no bindings, no blinking. Base size 1280 × 720.

## Files

- `to-confirm.djson`: the dashboard, with its `.metadata` sidecar.
- `to-confirm.djson.ressources`: a zip of three images:
  - `arrow.png`: 64 × 32, opaque, points right, red square top-left.
  - `ring.png`: 32 × 32, green ring on a transparent background.
  - `arrow72.png`: `arrow.png` with a 72 dpi `pHYs` chunk, so it is described as 85 × 42 (`docs/format/package.md`, "Images").
- `feature-widget.djson`: the widget used by the Widget screen, 240 × 120. Its first two screens are `WIDGET 0` blue and `WIDGET 1` orange. The third uses a half-green screen background over the blue dashboard background. All have a yellow square top-left.
- `_SHFonts/TurretRoad-Regular.ttf`, `_SHFonts/TurretRoad-Medium.ttf`: the bundled font (family `Turret Road`), under the SIL Open Font License in `OFL.txt`. Every label and most texts use it.

The JSON is indented for diffs; SimHub reads it like its own compact files. Edit it by hand, keeping each case inside its grid cell.

## Screens

| Screen | Cases | Open question |
|---|---|---|
| Text alignment and padding | `HorizontalAlignment` 0–2 with `VerticalAlignment` 1 (first row), `VerticalAlignment` 0–2 with `HorizontalAlignment` 1 (second row), `TextPadding` on each side and all four, box smaller than its text, text with `BorderStyle` | Placement with the real font's line metrics |
| Text fonts and wrapping | Bundled font with no weight, `Medium`, `Bold`, `Thin`, `Italic`; sizes 12/20/48; half-alpha `TextColor`; `\r\n` in `Text`; long text without `TextWrapping`, with `TextWrapping` 2, centred, overflowing the box | Bundled font never seen drawn; faces it lacks; lines below the box |
| Monospaced text | Proportional reference, `UseMonospacedText` with `CharWidth`/`SpecialCharsWidth`, explicit `SpecialChars`, alignments, cells narrower than glyphs, letters, padding | Cells with the real font |
| Rectangle and Ellipse | Translucent `EllipseColor` over the fill, `Opacity` 50 with a stroke, `EllipseThickness` 70 and 130 on a 120 box, 70 on a 240 × 60 box, −12, `EllipseColor`/`EllipseThickness`/`FillColor` left out, `Rotation` 30 on a 240 × 60 box | Stroke geometry, missing keys, whole-item opacity |
| Images | `arrow72` with `AutoSize` and scale 2; `AutoSize` with a written 120 × 120 box (grey outline) and `Rotation` 90 | Described size vs pixels; rotation centre of an `AutoSize` image |
| Linear gauge | `Maximum` equal to `Minimum`, `Steps` with `GaugeAlignment` 1 and 2, `GaugeImage` (`arrow` at 50 % from either end and vertical, `ring` over the gauge colour, `arrow` with `Steps`), `Opacity` 50, `BorderStyle` with radii, a one-sided border of 40, an inverted range with `Steps` | Every case is assumed |
| Widget | `AutoSize` false with a 160 × 200 box (grey outline; narrower and taller than the widget); `AutoSize` true with a written 360 × 180 box and `Rotation` 90 (grey outline); a widget with distinct dashboard and screen background colours | Placement for another box size, rotation centre, embedded background painting |
| GradientItem | Absolute points, Pad on both sides, omitted attributes, zero/one stop, unsorted stops, solid brush, one-sided border over a fading gradient, Reflect/Repeat and radial brush | Brush defaults and geometry, which encodings SimHub accepts, and behaviour outside the verified Pad cases |
| Layer repetitions | Direct `WidgetItem`, `WidgetItem` in a nested layer, and `WidgetItem` above a rectangle in a vertical `GroupItem`, all in layers with `Repetitions: 2` | Whether widgets appear in copies and whether an omitted widget leaves a gap in a copied stack |

## Encodings that are not certain

Encodings come from real SimHub files or from cases already confirmed in `fixtures/regression/`, except for `PrepareRepetitions` (written on repeating layers by OpenDash's `serialize.ts`, purpose unknown) and the unconfirmed brush encodings from WPF on the `GradientItem` screen (see `docs/format/simhub-item-model.md`). A wrong encoding is ignored by SimHub without an error, so if a case looks like its default in a screenshot, the encoding may be the cause.

## Loading it in SimHub

No development tools are needed on the SimHub machine:

1. On github.com, open `fixtures/to-confirm.simhubdash` in the branch of the pull request (or `main`) and click **Download raw file**.
2. Double-click the downloaded file to import it with SimHub's importer. It is listed as **To confirm**, probably without a preview image: it has no `.djson.png` thumbnail or `.NN.png` screen previews. That is not an import failure.
3. Restart SimHub, so the bundled Turret Road font is drawn (SimHub only reads new fonts at start-up).
4. Open it in Dash Studio and check that the labels are in Turret Road, not a default sans, before taking screenshots.
5. Post the screenshots on the pull request or issue that asked for them, and say whether the dashboard loaded without errors.

For developers: `fixtures/to-confirm.simhubdash` is built from this folder by `npm run fixture:package` and committed. After editing anything here, run it and commit the package with the change; a test fails while the committed package is out of date.

## Confirming cases

1. The owner sends screenshots of the screens, for example attached to the pull request or issue that asked for them. There is no naming to follow: each screen is identified by the title drawn at its top.
2. The reviewer identifies each screen by its title and compares every case with what `docs/format/` says SimHub does.
3. In one PR, the confirmed cases move to `fixtures/regression/`, and `docs/format/` marks each fact verified, citing the pull request or issue where the screenshots were posted. A case SimHub contradicts gets its fact corrected first.

Screenshots are not committed. Once a behaviour is confirmed, `docs/format/` and the regression dashboard carry it.
