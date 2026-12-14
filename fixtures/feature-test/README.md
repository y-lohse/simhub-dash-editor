# Feature-test dashboard

A SimHub dashboard authored for this project. Every screen covers one area of M1 rendering, and every case is labelled by a grey text item above it, naming the input (not the expected result). Once the owner has loaded it in SimHub, its screenshots are the visual reference for M1.

Static values only: no bindings, no blinking. Base size 1280 × 720.

## Files

- `feature-test.djson` — the dashboard, with its `.metadata` sidecar.
- `feature-test.djson.ressources` — zip of two images drawn for this fixture: `arrow.png` (64 × 32, opaque, points right, red square top-left) and `ring.png` (32 × 32, green ring on a transparent background).
- `feature-widget.djson` — the widget used by the Widget screen: 240 × 120, two screens (`WIDGET 0` blue, `WIDGET 1` orange, both with a yellow square top-left).
- `_SHFonts/TurretRoad-Regular.ttf`, `_SHFonts/TurretRoad-Medium.ttf` — the bundled font (family `Turret Road`), under the SIL Open Font License in `OFL.txt`. Every label and most texts use it.

The JSON is indented for diffs; SimHub reads it like its own compact files. Edit it by hand, keeping each case inside its grid cell.

## Screens

| Screen | Cases |
|---|---|
| Shared properties | `Rotation` 0/30/90/−45 (rectangle with a thick left border, text item), `Opacity` 50 and 0, `Visible` false, `BackgroundColor` behind an ellipse, `BorderStyle` uniform and per-side widths, per-corner radii, widths + radii |
| Rectangle and Ellipse | fills (opaque, half alpha), border-only rectangle, pill and over-large radii, ellipse fill/stroke/thickness 0, 1, 12, stroke only, non-square, ellipse with `BorderStyle`, draw order |
| Text alignment and padding | `HorizontalAlignment` × `VerticalAlignment` 0–2 grid, `TextPadding` on each side and all four, box smaller than its text, text with `BorderStyle` |
| Text fonts and wrapping | bundled font with no weight, `Medium`, `Bold`, `Thin`, `Italic`; `Arial` regular, bold, italic, both; sizes 12/20/48; half-alpha `TextColor`; `\r\n` in `Text`; long text without `TextWrapping`, with `TextWrapping` 2, centred, overflowing the box |
| Monospaced text | proportional reference, `UseMonospacedText` with `CharWidth`/`SpecialCharsWidth`, explicit `SpecialChars`, alignments, cells narrower than glyphs, letters, padding |
| Images | native size, stretched, squashed, `AutoSize` with `AutoSizeScale` 1, 2.5, absent, and with a box that does not match the image, transparent image over `BackgroundColor`, `Rotation` 90/180, `Opacity` 50 |
| Layers | draw order inside a layer, three nested levels, `Group` false, layer `Opacity` 50 (opaque child, half-opaque child, overlapping children), hidden layer, hidden child |
| Layer repetitions | `Repetitions` 0, 3 down, 4 across, 2 diagonal, a repeated layer inside a repeated layer, `RepeatTopOffset` left out |
| GroupItem | children positioned in the group, a child past the group's box, group `Opacity` 50 over overlapping children, nested groups, a group in a layer, group with `BorderStyle` |
| GradientItem | horizontal, vertical, diagonal, three stops, `StartPoint` 0.6 (pad), brush `@Opacity`, transparent stop, `Rotation` 45 |
| Linear gauge | `GaugeOrientation` 0/1 × `GaugeAlignment` 0/1/2, `Steps` 10 and 5, `UseAlternateStyle`, values 0, above `Maximum`, below `Minimum`, a shifted and a reversed range, half-alpha `GaugeColor` with `BorderStyle` |
| Widget | `InitialScreenIndex` 0 and 1, a box twice the widget's size, `AutoSize` false with a box of another aspect, `Opacity` 50 |

## Encodings that are not certain

Every key, `$type` and value encoding is copied from real SimHub files in the corpus, except the ones below; `docs/format/simhub-item-model.md` has the sources. A wrong one is ignored by SimHub without an error, so a case that looks like its default in the screenshots points here.

- `FontStyle: "Italic"`, `TextPadding.Padding*` and the repetition keys (`RepeatTopOffset`, `RepeatLeftOffset`, `PrepareRepetitions`) come from OpenDash, not from the corpus.
- `TextWrapping: 2` is the only value in the corpus; reading it as `Wrap` assumes WPF's enum order.
- `GroupItem` layouts: the corpus only has `0` for `ChildsPositioning`, `ChildsPositioningAlignment`, `ChildAlignmentHorizontal` and `ChildAlignmentVertical`, so every group here uses `0` and the other layouts are not covered. Setting a layout on a copy of a group in Dash Studio and sharing the saved `.djson` would tell us their numbers.
- `LinearGaugeItem.PAW`, present on every corpus gauge, is left out: what it holds is unknown, and it looks derived from the value.
- `GaugeOrientation`/`GaugeAlignment` numbers are seen in the corpus, but what each number means comes from OpenDash.

## Loading it in SimHub

1. Build the package: `npm run fixture:package` writes `fixtures/feature-test.simhubdash`.
2. On the SimHub machine, double-click the file to import it with SimHub's importer. It is listed as **Feature test**.
3. Restart SimHub, so the bundled Turret Road font is drawn (SimHub only reads new fonts at start-up).
4. Open it in Dash Studio and report on the pull request whether it loaded without errors.

## Capturing the screenshots

- One PNG per screen, at the full base resolution of 1280 × 720 (no scaling, no window frame).
- Name each file after its screen: `Shared properties.png`, `Rectangle and Ellipse.png`, … (the screen names are in the table above, and in the title at the top of each screen).
