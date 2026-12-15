# Regression dashboard

A SimHub dashboard authored for this project. It holds the cases whose SimHub behaviour has been confirmed by an owner screenshot (`fixtures/simhub-screenshots/`, recorded in `docs/format/simhub-item-model.md`, "Seen in SimHub"). It is never loaded into SimHub. Its renders are the reference for spotting changes in our own renderer. Rules for what goes here: `docs/conventions.md`, "Authored visual fixtures".

Every screen covers one topic. Each case is labelled by a grey text item above it, naming the input (not the expected result). The labels match the ones in the screenshots. Static values only: no bindings, no blinking. Base size 1280 × 720.

## Files

- `regression.djson`: the dashboard, with its `.metadata` sidecar.
- `regression.djson.ressources`: a zip of two images drawn for these fixtures:
  - `arrow.png`: 64 × 32, opaque, points right, red square top-left.
  - `ring.png`: 32 × 32, green ring on a transparent background.
- `feature-widget.djson`: the widget used by the Widget screen, 240 × 120. It has two screens: `WIDGET 0` blue and `WIDGET 1` orange, both with a yellow square top-left.
- `_SHFonts/TurretRoad-Regular.ttf`, `_SHFonts/TurretRoad-Medium.ttf`: the bundled font (family `Turret Road`), under the SIL Open Font License in `OFL.txt`. Every label uses it.

The JSON is indented for diffs; SimHub reads it like its own compact files. Edit it by hand, keeping each case inside its grid cell.

## Screens

| Screen | Cases |
|---|---|
| Shared properties | `Rotation` 0/30/90 (rectangle with a thick left border) and −45 (text item); `Opacity` 50 and 0; `Visible` false; `BackgroundColor` behind an ellipse; `BorderStyle`: uniform widths, per-side widths, per-corner radii, widths + radii |
| Rectangle and Ellipse | Fills: opaque, half alpha. Border-only rectangle. Pill and over-large radii. Ellipse with thickness 0, 1 and 12, stroke only, non-square, with `BorderStyle`. Draw order |
| Text fonts and wrapping | `Arial` regular, and bold + italic |
| Images | Native size, stretched, squashed. `AutoSize` with `AutoSizeScale` 2.5, with the key absent, and with a box that does not match the image. Transparent image over `BackgroundColor`. `Rotation` 90/180. `Opacity` 50 |
| Layers | Draw order inside a layer. Three nested levels. Layer `Opacity` 50 with a half-opaque child, and with overlapping children. Hidden layer, hidden child |
| Layer repetitions | `Repetitions` 0, 4 across, 2 diagonal, a repeated layer inside a repeated layer, `RepeatTopOffset` left out |
| GroupItem | Children positioned in the group. A child past the group's box. Group `Opacity` 50 over overlapping children. Nested groups. A group in a layer. A group with `BorderStyle` |
| GroupItem layout | `ChildsPositioning` 1, 2 and 3. Each cell shows a behaviour the others don't: alignment 0 keeping a written `Left`, the Stretch and bottom-alignment margin quirks, centring with margins, a hidden child, layout values on a `ChildsPositioning` 0 group, `ChildAlignmentHorizontal` 1–4 and `ChildAlignmentVertical` 1–4 with padding and margin, `ChildAlignmentHorizontal` on horizontal stacking |
| GradientItem | Vertical, diagonal, three stops, `StartPoint` 0.6 (pad), brush `@Opacity`, transparent stop, `Rotation` 45 |
| Linear gauge | `GaugeOrientation` 0/1 × `GaugeAlignment` 0/1/2. `Steps` 10 (two values) and 5. `UseAlternateStyle`. Values above `Maximum` and below `Minimum`. A shifted range and a reversed range. Half-alpha `GaugeColor` with `BorderStyle` |
| Widget | `InitialScreenIndex` 1, a box larger than the widget, `AutoSize` false with a box of another aspect, `Opacity` 50 |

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

The behaviours no case shows any more are covered by unit tests: the GroupItem layout cells without padding or margin (`group-layout.test.ts`), the text alignment cells (`text-layout.test.ts`), the FontWeight/FontStyle names (`font-resolution.test.ts`) and a gauge at its minimum (`linear-gauge-item.test.ts`).
