# To-confirm dashboard

A SimHub dashboard authored for this project, and the only one the owner loads into SimHub. It holds the cases that still need an owner screenshot: SimHub-specific behaviour that matters for real dashboards and that the editor can only guess. The bar a case must meet is in `docs/conventions.md`, "Authored visual fixtures". Once a case is confirmed, it moves to `fixtures/regression/` in one PR, and `docs/format/` marks the fact verified.

Every screen covers one topic. Each case is labelled by a grey text item above it, naming the input (not the expected result). Static values only: no bindings, no blinking. Base size 1280 × 720.

## Files

- `to-confirm.djson`: the dashboard, with its `.metadata` sidecar.
- `to-confirm.djson.ressources`: a zip of images, among them:
  - `arrow.png`: 64 × 32, opaque, points right, red square top-left.
  - `ring.png`: 32 × 32, green ring on a transparent background.
  - `marked-png`, `marked-jpg`, `turned-jpg`, `tick.svg` and `tick-viewbox.svg`: the pictures of the "Images" screen, added by the editor's own code (`src/model/images-screen.test.ts`).
- `_SHFonts/TurretRoad-Regular.ttf`, `_SHFonts/TurretRoad-Medium.ttf`: the bundled font (family `Turret Road`), under the SIL Open Font License in `OFL.txt`. Every label uses it.
- `_SHFonts/Oxanium-VariableFont_wght.ttf` (a variable font, 200 to 800) and `_SHFonts/StintUltraCondensed-Regular.ttf`: the fonts of the "Google fonts" screen, as the editor packs them, with their licences in `Oxanium OFL.txt` and `Stint Ultra Condensed OFL.txt`.

The JSON is indented for diffs; SimHub reads it like its own compact files. Edit it by hand, keeping each case inside its grid cell.

## New dashboard

`new-dashboard.simhubdash` is a second dashboard, made by the editor's "New dashboard" and settings (`src/model/new-dashboard.test.ts` checks that it is still what the code produces; `UPDATE_FIXTURE=1 npx vitest run src/model/new-dashboard.test.ts` writes it again). It is not part of `to-confirm.simhubdash`. Double-click it, and check: SimHub imports it without a message; the list shows it as **New dashboard é (renamed)**, not by its folder **New dashboard é**, with an empty picture; Dash Studio opens it at 800 × 480 with one empty screen **Main**, plain blue (`#1E5AA8`, the dashboard's background, seen through the screen).

## Screens

| Screen | Cases | Open question |
|---|---|---|
| Skew and blur | `SkewAngleX`, `SkewAngleY`, both, and with `Rotation`; `BlurRadius` on rectangles, a text and an image, negative, with a border and with `Rotation` | What do they turn or slant around, and in which order? Is the background and border blurred too, and what does a negative radius do? The grey outline is where the item is without its skew. |
| Text mask and shadow | `TextMask` with a shorter text at each alignment, without a text, longer than the text and without `TextMaskColor`; `ShadowDepth`, `ShadowDirection` and `ShadowBlur`, and no `ShadowColor` | Where is the mask drawn, and when? How dark is the shadow, and where does it fall? |
| Gauge fill and ellipse image | a gauge without `PAW` and two whose `PAW` disagrees with `Value`; `EllipseBackgroundImage` with a clear and a filled ellipse, a transparent image and a thick outline | Does the gauge fill to `Value` (70, 70 and 30 %)? Is the image clipped to the ellipse, and over or under `FillColor`? |
| Arc gauge | a 280 × 140 box without and with `UseEllipse` (the second with a 45° arc over its full circle); `CompleteCircleEnabled` on a half circle with a see-through unfilled colour; a value above and below the range | Where does the circle sit in a wide box? Where does 45° fall on an ellipse? Is the whole circle drawn, showing through the unfilled colour? Does the arc stop at its ends? |
| Button | a disabled button with an image, a border and a child; two to hold with the pointer (`PressedOpacity` 25, and without the key); one to click once (`ButtonStyle` 1) | Is only the image faded, or the whole button? How does a held button look, with and without `PressedOpacity`? Does `ButtonStyle` 1 stay pressed after a click? |
| New items | one item of each type exactly as the editor's floating bar adds it, placed by a click: text, rectangle, ellipse, image, gradient, linear gauge, arc gauge, button, widget (`src/model/new-items.test.ts` checks that they are still what the code produces) | Does the dashboard load without errors, and is every type drawn as the editor draws it? The image and the widget have nothing chosen, so SimHub should draw nothing for them (their labels stand alone). Is the text in Segoe UI at size 50? |
| Screen background image | a square transparent image as a 16:9 screen's `Background`, over an opaque `BackgroundColor` | Is it stretched to the screen, fitted, cropped, tiled or shown at its own size? Is the colour seen through it? |
| Images | a PNG, a JPG, a JPG whose EXIF says to turn it, an SVG with `width` and `height`, one with a `viewBox` only, each with `AutoSize`; the first SVG stretched to 240 × 240 | Are all drawn (the descriptor of an SVG is a guess)? Is each grey box the size of its picture? Is the EXIF picture turned? Is the stretched SVG sharp? In the PNG and both JPGs the red square should be at the top left, the white bar at the bottom. |
| Google fonts | a variable font without `FontWeight`, with `ExtraLight` and with `Bold`; a font whose family is "Stint Ultra Condensed", named `Stint` and by its full name; `Stint` in `Bold`, which the font does not have | Are the three weights of the first row different, and is the first one Regular rather than hair-thin? Are both names of the second row drawn in the narrow slab font? Is the last one thickened? |

The editor does not draw skew, blur, text masks, text shadows or ellipse images yet, so its baselines show these items without them. Image filters have no case: their keys are unknown.

The dashboard always keeps at least one screen so SimHub can still load it; new cases go on a screen named after their topic.

## Encodings

Every encoding comes from real SimHub files or from cases in `fixtures/regression/`, except `SkewAngleX` and `SkewAngleY`: their names are from `docs/format/`, and no file seen uses them. A wrong encoding is ignored by SimHub without an error, so if a case looks like its default in a screenshot, the encoding may be the cause.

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