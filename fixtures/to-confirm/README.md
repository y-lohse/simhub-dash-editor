# To-confirm dashboard

A SimHub dashboard authored for this project, and the only one the owner loads into SimHub. It holds the cases that still need an owner screenshot: SimHub-specific behaviour that matters for real dashboards and that the editor can only guess. The bar a case must meet is in `docs/conventions.md`, "Authored visual fixtures". Once a case is confirmed, it moves to `fixtures/regression/` in one PR, and `docs/format/` marks the fact verified.

Every screen covers one topic. Each case is labelled by a grey text item above it, naming the input (not the expected result). Static values only: no bindings, no blinking. Base size 1280 × 720.

## Files

- `to-confirm.djson`: the dashboard, with its `.metadata` sidecar.
- `to-confirm.djson.ressources`: a zip of two images:
  - `arrow.png`: 64 × 32, opaque, points right, red square top-left.
  - `ring.png`: 32 × 32, green ring on a transparent background.
- `_SHFonts/TurretRoad-Regular.ttf`, `_SHFonts/TurretRoad-Medium.ttf`: the bundled font (family `Turret Road`), under the SIL Open Font License in `OFL.txt`. Every label and text uses it.

The JSON is indented for diffs; SimHub reads it like its own compact files. Edit it by hand, keeping each case inside its grid cell.

## Screens

| Screen | Cases | Open question |
|---|---|---|
| Text alignment and padding | `VerticalAlignment` 2 with `HorizontalAlignment` 1 | Placement with the real font's line metrics |
| Text fonts and wrapping | Long text with `TextWrapping` 2 | Wrap points and line spacing with the bundled font |
| Monospaced text | `UseMonospacedText` with `CharWidth` 30 and `SpecialCharsWidth` 12, the same with `SpecialChars` `"."`, `HorizontalAlignment` 2, `CharWidth` 16 (cells narrower than the glyphs) | Cells with the real font |
| Linear gauge | `GaugeImage` `arrow` at 50 %, `GaugeImage` `ring` (transparent) at 70 % over the gauge colour | How the image is drawn on the fill |

## Encodings

Every encoding comes from real SimHub files or from cases in `fixtures/regression/`. A wrong encoding is ignored by SimHub without an error, so if a case looks like its default in a screenshot, the encoding may be the cause.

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
