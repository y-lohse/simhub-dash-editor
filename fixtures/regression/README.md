# Regression dashboard

A SimHub dashboard authored for this project. It holds settled behaviour: cases confirmed by an owner screenshot (recorded in `docs/format/simhub-item-model.md`, "Seen in SimHub", which says where each screenshot is), and cases whose behaviour `docs/format/` records as **assumed** with a solid source. It is never loaded into SimHub. Its renders are the reference for spotting changes in our own renderer. Rules for what goes here: `docs/conventions.md`, "Authored visual fixtures".

Every screen covers one topic. Each case is labelled by a grey text item above it, naming the input (not the expected result). The labels of confirmed cases match the ones in the owner screenshots that `docs/format/` cites. Static values only: no bindings, no blinking. Base size 1280 × 720.

## Files

- `regression.djson`: the dashboard, with its `.metadata` sidecar.
- `regression.djson.ressources`: a zip of images drawn for these fixtures:
  - `arrow.png`: 64 × 32, opaque, points right, red square top-left.
  - `ring.png`: 32 × 32, green ring on a transparent background.
  - `arrow72.png`: `arrow.png` with a 72 dpi `pHYs` chunk, so it is described as 85 × 42 (`docs/format/package.md`, "Images").
  - `marked-png`, `marked-jpg`, `turned-jpg`, `tick.svg` and `tick-viewbox.svg`: the pictures of the "Images 2" screen, added by the editor's own code (`src/model/images-screen.test.ts`).
- `feature-widget.djson`: the widget used by the Widget and Layer repetitions screens, 240 × 120. Its first two screens are `WIDGET 0` blue and `WIDGET 1` orange. The third uses a half-green screen background over the blue dashboard background. All have a yellow square top-left.
- `_SHFonts/TurretRoad-Regular.ttf`, `_SHFonts/TurretRoad-Medium.ttf`: the bundled font (family `Turret Road`), under the SIL Open Font License in `OFL.txt`. Every label and most texts use it.
- `_SHFonts/D-DINCondensed-Bold.ttf`: unmodified [Datto D-DIN](https://github.com/amcchord/datto-d-din/tree/e199c8441e758d6e492cd01ef52c3c67ba4bae26), under the SIL Open Font License in `_SHFonts/OFL.txt`. The same upstream font and `D-DINExp-Italic.ttf` are used in `src/model/test-fixtures/`.
- `_SHFonts/Oxanium-VariableFont_wght.ttf` (a variable font, 200 to 800) and `_SHFonts/StintUltraCondensed-Regular.ttf`: the fonts of the "Google fonts" screen, as the editor packs them, with their licences in `Oxanium OFL.txt` and `Stint Ultra Condensed OFL.txt`.

The JSON is indented for diffs; SimHub reads it like its own compact files. Edit it by hand, keeping each case inside its grid cell.

## Screens

| Screen | Cases |
|---|---|
| Shared properties | `Rotation` 0/30/90 (rectangle with a thick left border) and −45 (text item); `Opacity` 50 and 0; `Visible` false; `BackgroundColor` behind an ellipse; `BorderStyle`: uniform widths, per-side widths, per-corner radii, widths + radii |
| Rectangle and Ellipse | Fills: opaque, half alpha. Border-only rectangle. Pill and over-large radii. Ellipse with thickness 0, 1 and 12, stroke only, non-square, with `BorderStyle`. Draw order |
| Rectangle and Ellipse 2 | Translucent `EllipseColor` over the fill, `Opacity` 50 with a stroke, `EllipseThickness` 70 and 130 on a 120 box, 70 on a 240 × 60 box, −12, `EllipseColor`/`EllipseThickness`/`FillColor` left out, `Rotation` 30 on a 240 × 60 box |
| Text alignment and padding | `HorizontalAlignment` 0–2 with `VerticalAlignment` 1 (first row), `VerticalAlignment` 0 and 1 with `HorizontalAlignment` 1 (second row), `TextPadding` on each side and all four, box smaller than its text, text with `BorderStyle`, `VerticalAlignment` 2 with `HorizontalAlignment` 1 |
| Text fonts and wrapping | `Arial` regular, and bold + italic. Bundled font with no weight, `Medium`, `Bold`, `Thin`, `Italic`; derived family `D-DIN DINCondensed` at `Bold`; sizes 12/20/48; half-alpha `TextColor`; `\r\n` in `Text`; long text without `TextWrapping`, with `TextWrapping` 2 (top-left, and centred), and overflowing the box |
| Images | Native size, stretched, squashed. `AutoSize` with `AutoSizeScale` 2.5, with the key absent, and with a box that does not match the image. Transparent image over `BackgroundColor`. `Rotation` 90/180. `Opacity` 50. `arrow72` with `AutoSize` and scale 2; `AutoSize` with a written 120 × 120 box (grey outline) and `Rotation` 90 |
| Layers | Draw order inside a layer. Three nested levels. Layer `Opacity` 50 with a half-opaque child, and with overlapping children. Hidden layer, hidden child |
| Layer repetitions | `Repetitions` 0, 4 across, 2 diagonal, a repeated layer inside a repeated layer, `RepeatTopOffset` left out |
| Layer repetitions 2 | Direct `WidgetItem`, `WidgetItem` in a nested layer, and `WidgetItem` above a rectangle in a vertical `GroupItem`, all in layers with `Repetitions: 2` |
| GroupItem | Children positioned in the group. A child past the group's box. Group `Opacity` 50 over overlapping children. Nested groups. A group in a layer. A group with `BorderStyle` |
| GroupItem layout | `ChildsPositioning` 1, 2 and 3. Each cell shows a behaviour the others don't: alignment 0 keeping a written `Left`, the Stretch and bottom-alignment margin quirks, centring with margins, a hidden child, layout values on a `ChildsPositioning` 0 group, `ChildAlignmentHorizontal` 1–4 and `ChildAlignmentVertical` 1–4 with padding and margin, `ChildAlignmentHorizontal` on horizontal stacking |
| GradientItem | Vertical, diagonal, three stops, `StartPoint` 0.6 (pad), brush `@Opacity`, transparent stop, `Rotation` 45. Absolute points, Pad on both sides, omitted attributes, zero/one stop, unsorted stops, solid brush, one-sided border over a fading gradient, Reflect |
| GradientItem 2 | Repeat and radial brush |
| Linear gauge | `GaugeOrientation` 0/1 × `GaugeAlignment` 0/1/2. `Steps` 10 (two values) and 5. `UseAlternateStyle`. Values above `Maximum` and below `Minimum`. A shifted range and a reversed range. Half-alpha `GaugeColor` with `BorderStyle`. `Maximum` equal to `Minimum` |
| Linear gauge 2 | `Value` 70, 70 and 30 without `PAW` or with one that disagrees; `Maximum` equal to `Minimum` (another value), `Steps` with `GaugeAlignment` 1 and 2, `GaugeImage` (`arrow` from the right end, vertical, with `Steps`), `Opacity` 50, `BorderStyle` with radii, a one-sided border of 40, an inverted range with `Steps`, `GaugeImage` `arrow` at 50 %, `GaugeImage` `ring` (transparent) at 70 % over the gauge colour |
| Widget | `InitialScreenIndex` 1, a box larger than the widget, `AutoSize` false with a box of another aspect, `Opacity` 50. `AutoSize` false with a 160 × 200 box (grey outline; narrower and taller than the widget); `AutoSize` true with a written 360 × 180 box and `Rotation` 90 (grey outline); a widget with distinct dashboard and screen background colours |
| Monospaced text | `CharWidth` 30 with `SpecialCharsWidth` 12, the same with `SpecialChars` `"."`, `HorizontalAlignment` 2, and `CharWidth` 16 (cells narrower than the glyphs) |
| Arc gauge | Clockwise and counter-clockwise, `SweepStartAngle`, a negative `SweepAngle`, `ArcThickness` thin, thick and over the radius, a box that is not square with and without `UseEllipse`, `SweepRangeSteps`, values below, at and above the range, a zero range, a minimum above the maximum, a range around 0, `CompleteCircleEnabled`, see-through colours, background and border, `Rotation` |
| Button | Image over the background; `IsEnabled` false at two `DisabledOpacity`; `PressedOpacity` and `PressedImage` at rest; `Opacity` 50; `AutoSize`; a `library:` image; border with radius and a child past the box; items in a row and a column; a button in a button; each kind of action and `ButtonStyle` 1 |
| Ellipse image | `EllipseBackgroundImage` `None`; an image over a clear and a filled ellipse, a transparent image, and with an outline 20 thick |
| Arc gauge 2 | A 280 × 140 box without and with `UseEllipse` (the second with a 45° arc over its full circle); `CompleteCircleEnabled` on a half circle with a see-through unfilled colour; a value above and below the range |
| Button 2 | A disabled button with an image, a border and a child; `PressedOpacity` 25 and without the key; `ButtonStyle` 1 with a `PressedImage` |
| New items | One item of each type exactly as the editor's floating bar adds it, placed by a click (`src/model/new-items.test.ts` checks that they are still what the code produces) |
| Screen background image | A square transparent image as a 16:9 screen's `Background`, over an opaque `BackgroundColor` |
| Images 2 | A PNG, a JPG, a JPG whose EXIF says to turn it, an SVG with `width` and `height`, one with a `viewBox` only, each with `AutoSize`; the first SVG stretched to 240 × 240 |
| Google fonts | A variable font without `FontWeight`, with `ExtraLight` and with `Bold`; a font whose family is "Stint Ultra Condensed", named `Stint` and by its full name; `Stint` in `Bold`, which the font does not have |
| Text mask and shadow | `TextMask` with a shorter text at each alignment, without a text, longer than the text and without `TextMaskColor` (SimHub draws none of them). `ShadowDepth` 10 falling to the default direction and to 0; `ShadowBlur` 10 with and without depth; no `ShadowColor` |
| Skew and blur | `SkewAngleX`, `SkewAngleY`, both, and with `Rotation` (the grey outline is where the item is without them); `BlurRadius` on rectangles, a text and an image, negative, with a border and with `Rotation` |

On the GroupItem layout screen, the labels shorten the keys:

| Label | Key |
|---|---|
| `Pos` | `ChildsPositioning` |
| `Align` | `ChildsPositioningAlignment` |
| `ChildH` | `ChildAlignmentHorizontal` |
| `ChildV` | `ChildAlignmentVertical` |
| `Padding` | `GroupPadding` |
| `Margin` | `ChildsMargin` |

T/B/L/R mean top/bottom/left/right. Every group is 240 × 110 and holds red, blue and green rectangles in that order. Their `Left`/`Top` are written as 0 unless the label says otherwise: SimHub computes the layout itself when it loads the dashboard, and so does the editor (`docs/format/simhub-item-model.md`).

The behaviours no case shows any more are covered by unit tests: the GroupItem layout cells without padding or margin (`group-layout.test.ts`) and a gauge at its minimum (`linear-gauge-item.test.ts`).

## Encodings that are not certain

Encodings come from real SimHub files, except for `PrepareRepetitions` (written on repeating layers by OpenDash's `serialize.ts`, purpose unknown) and the brush encodings from WPF on the `GradientItem` screens (see `docs/format/simhub-item-model.md`).