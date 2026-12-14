# Dashboard package and folder layout

How a dashboard's files are laid out on disk and inside a `.simhubdash`. Item-level format: `simhub-item-model.md`.

Corpus evidence below refers to:
- `simhub-dash/Revision Endurance/` (https://github.com/y-lohse/simhub-dash): `Revision Endurance.simhubdash` (exported by SimHub 9.10.15, per its `.metadata`) and `source/` (the same dashboard's folder as stored in that repo).
- `simhub-dashes/` (https://github.com/Blumlaut/simhub-dashes): the folders `ADU5`, `IC-7`, `Porsche 992 GT3`, `Porsche 992 GT3 Cup`, `UC-10`, which the repo's `mklinks.bat` junctions into `C:\Program Files (x86)\SimHub\DashTemplates\`, so they are real SimHub dashboard folders; and `Idle Screen.simhubdash`.

- `.simhubdash` is a zip containing one folder. **Verified**: every entry of `Revision Endurance.simhubdash` starts with `Revision Endurance\`, every entry of `Idle Screen.simhubdash` with `Button Hub\`.
- The `.simhubdash` file name need not match the folder inside it. **Verified**: `Idle Screen.simhubdash` contains `Button Hub\Button Hub.djson`.
- The main dashboard is usually `<folder>/<folder>.djson`, but not always, even in a folder SimHub itself uses. **Verified**: in `UC-10/` the main dashboard is `Haltech UC-10.djson` (the one with `.metadata`, thumbnail and screen previews); `source/` holds `Revision Endurance.djson`. The other corpus folders (`ADU5`, `IC-7`, both Porsche folders, and the folders inside both packages) match.
- Zip entry names use `\` as the path separator. **Verified**: both packages (e.g. `Revision Endurance\_SHFonts\JetBrainsMono-VariableFont_wght.ttf`).
- Sidecars sit next to their `.djson` and are named `<name>.djson.<suffix>`: `.metadata` (JSON), `.ressources` (a zip of images), `.carclasses` (JSON), `.png` (thumbnail), `.NN.png` (one preview per screen). **Verified**: all present for `Revision Endurance.djson` in the package; its `.ressources` opens as a zip of `.png` files (so does `UC-10/BlumAlerts.djson.ressources`); its `.metadata` has `ScreenCount: 2` and there are `.00.png` and `.01.png`.
- Only the main dashboard has a `.metadata`, a thumbnail and screen previews. **Assumed**, consistent with all six corpus dashboards: each has exactly one `.metadata`, on the `.djson` that also has the `.png` and `.NN.png` files. Used to find the main dashboard when it isn't named after its folder (`UC-10/`, `source/`).
- Widget `.djson` files can have their own `.ressources` and `.carclasses`. **Verified**: `UC-10/BlumAlerts.djson.ressources`, `UC-10/HeroWidgets.djson.ressources`, `Porsche 992 GT3/BrakeBias.djson.ressources`; `source/Setting.djson.carclasses`, `source/Timing Row.djson.carclasses`.
- A `.carclasses` can exist without its `.djson`. **Verified**: `AMS2 GT3.djson.carclasses` has no `AMS2 GT3.djson`. Kept as an uninterpreted file.
- Fonts are `_SHFonts/*.ttf`. **Verified**: two `.ttf` files under `_SHFonts\` in `Revision Endurance.simhubdash`, one in `Idle Screen.simhubdash`.
- Packages may contain other folders, e.g. `JavascriptExtensions/`. **Verified**: `Revision Endurance\JavascriptExtensions\sample.js`, `Button Hub\JavascriptExtensions\sample.js`. Kept as uninterpreted files.
- `_Backups/` in a dashboard folder holds older copies of the main `.djson` and is not part of an export. **Assumed**: `source/_Backups/` holds `Revision Endurance_b1.djson` … `_b5.djson`, and the exported package has no `_Backups` entry.
- `WidgetItem.FileName` is a file name in the dashboard folder, extension included. **Verified**: every `FileName` in the corpus (e.g. `BlumAlerts.djson` in `UC-10/Haltech UC-10.djson`) names a top-level `.djson` of its folder (ignoring case, see the next bullet). Widgets can use widgets (`Porsche 992 GT3 Cup/CommonItems.djson` uses `BrakeBias.djson`).
- `WidgetItem.FileName` is matched without regard to case. **Assumed**: SimHub runs on Windows, whose file system ignores case.

## File layout

- A `.djson` is compact JSON (no whitespace between tokens), UTF-8 without a byte order mark. **Verified**: every `.djson` in both packages. The folders match, except that `source/Revision Endurance.djson` ends with a line break.
- A `.djson.metadata` is JSON indented by two spaces, with CRLF line endings. **Verified**: the `.metadata` in both packages. The three `.metadata` files in `simhub-dashes/` folders use LF. **Assumed**: git converted their line endings.

## Images

- Each `Images[]` descriptor names its `.ressources` entry `<Name><Extension>`, and `Length` is that entry's size in bytes. **Verified**: every descriptor of every `.djson` in the corpus resolves that way with a matching `Length`, and no `.ressources` holds an entry without a descriptor.
- A `.ressources` can be an empty zip. **Verified**: `UC-10/DoubleHeroWidget.djson.ressources`, `Porsche 992 GT3 Cup/PITLIMITER_OVERLAY.djson.ressources` and `Porsche 992 GT3 Cup/FuelAlarm.djson.ressources` are 22-byte zips with no entries, and their `.djson` has `"Images": []`. Other dashboards with no images have no `.ressources` (`source/Brake Indicator.djson`). Whether SimHub needs the empty file is unknown, so it is kept.
- `ImageItem.Image` is the `Name` of a descriptor in the same `.djson`'s `Images`; widgets use their own `Images` and `.ressources`. **Verified**: every non-empty `Image` in the corpus resolves that way (e.g. `UC-10/BlumAlerts.djson`, which has its own `.ressources`).

## Fonts

- `TextItem.Font` names a font by the typographic family in its name table (name ID 16) when it has one, else by its family (name ID 1). **Assumed**; it matches the corpus for `JetBrains Mono` (`Revision Endurance`) and `New X Digital tfb` (`UC-10`, `IC-7`).
- The name `TextItem.Font` uses is not always one in the name table. **Verified**: `UC-10/_SHFonts/D-DINCondensed-Bold.ttf` has family `D-DIN Condensed` (ID 1), subfamily `DINCondensed-Bold` and no ID 16, yet `UC-10` and `IC-7` items use `"Font": "D-DIN DINCondensed"`. How WPF derives that name is unknown (see the note on Condensed/Narrow families in `simhub-item-model.md`).
- A font bundled in `_SHFonts/` was not used in the owner's SimHub: **verified** (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/03 Text fonts and wrapping.jpg), every `"Font": "Turret Road"` item of the feature-test dashboard is drawn in a default sans, although `_SHFonts/TurretRoad-Regular.ttf` has family `Turret Road` (name ID 1). Why is unknown: SimHub may not have been restarted after the import, or may not load fonts from an imported folder.
- `TextItem.Font` is matched against the dashboard's fonts without regard to case. **Assumed**: Windows font family names ignore case.
- A `TextItem.Font` that names no font in `_SHFonts/` uses a font installed on the PC. **Assumed**: `Porsche 992 GT3 Cup` items use `Arial` (98 items) and `Idle Screen.simhubdash` items use `Segoe UI` (16) and `Global User Interface` (2, a WPF composite font), standard Windows fonts that neither bundles. The editor cannot know the PC's fonts, so it draws these with the browser's `sans-serif` font and a warning. It does the same for `D-DIN DINCondensed` (previous bullet): it does not guess a mapping to the bundled `D-DIN Condensed`.
- `TextItem.FontWeight` holds a WPF `FontWeights` name, compared without regard to case, or a whole number 1–999 (an OpenType weight). The names map to weights: `Thin` 100, `ExtraLight`/`UltraLight` 200, `Light` 300, `Normal`/`Regular` 400, `Medium` 500, `DemiBold`/`SemiBold` 600, `Bold` 700, `ExtraBold`/`UltraBold` 800, `Black`/`Heavy` 900, `ExtraBlack`/`UltraBlack` 950. **Verified** that the corpus values are such names: `Thin`, `Medium` (`UC-10`, `IC-7`), `Bold` (`Revision Endurance`, `Porsche 992 GT3 Cup`). **Assumed** that SimHub reads them with WPF's `FontWeightConverter`; the names, numbers and parsing are in WPF's source (`FontWeights.cs`, `FontWeightStringToKnownWeight`, github.com/dotnet/wpf).
- `TextItem.FontStyle` holds `Normal`, `Italic` or `Oblique`, compared without regard to case. **Assumed** from WPF's `FontStyles.cs` (`FontStyleStringToKnownStyle`); no corpus item sets it.
- `FontWeight` and `FontStyle` select a face of the family by its weight (OS/2 `usWeightClass`, or the range of a variable font's `wght` axis) and its italic/oblique flag (OS/2 `fsSelection`). **Assumed**: the editor leaves this to the browser's CSS font matching, which may differ from WPF's for a weight between two faces. `Revision Endurance` bundles `JetBrains Mono` as two variable fonts (`wght` 100–800), upright and italic, and its items use `Normal` and `Bold`.
