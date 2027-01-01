# Dashboard package and folder layout

How a dashboard's files are laid out on disk and inside a `.simhubdash`. Item-level format: `simhub-item-model.md`.

Corpus evidence below refers to these repositories at the pinned commits, where it can be re-checked:
- `simhub-dash/Revision Endurance/` (https://github.com/y-lohse/simhub-dash at commit `19c9597ec51970fd5f3e72bce62a2b14df0b6bac`; both files are committed byte-exact in `fixtures/revision-endurance/`): `Revision Endurance.simhubdash` (exported by SimHub 9.10.15, per its `.metadata`) and `source/` (the same dashboard's folder as stored in that repo).
- `simhub-dashes/` (https://github.com/Blumlaut/simhub-dashes at commit `42aac46b6a496c2133ca2f903cafdf8db919e031`; not in this repository): the folders `ADU5`, `IC-7`, `Porsche 992 GT3`, `Porsche 992 GT3 Cup`, `UC-10`, which the repo's `mklinks.bat` junctions into `C:\Program Files (x86)\SimHub\DashTemplates\`, so they are real SimHub dashboard folders; and `Idle Screen.simhubdash`.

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
- A descriptor's `Width` and `Height`, when present, are usually the image's size in WPF device-independent pixels (1/96 inch), not its pixel size: `floor(pixels × 96 / dpi)`, with the dpi from the PNG's `pHYs` chunk (96 without one). **Verified** for 58 of the 59 corpus descriptors that have both keys and an entry (the `.djson` files of every corpus folder, `_Backups` excluded): e.g. `Revision Endurance.djson`'s `engine`, 424 × 306 px at 72 dpi, is described as 565 × 407; `UC-10/Haltech UC-10.djson`'s `triplehero1280x480`, 1280 × 480 px at 300 dpi, as 409 × 153. The exception is `Revision Endurance.djson`'s `spoiler-icon`: 413 × 288 px at 72 dpi, described as 413 × 288. The other 30 descriptors with an entry have neither key. The `arrow` and `ring` images of `fixtures/regression/` and `fixtures/to-confirm/` have no `pHYs` and are described at their pixel size; `fixtures/regression/`'s `arrow72` is `arrow` with a 72 dpi `pHYs` (2835 px/m), 64 × 32 px described as 85 × 42.
- `ImageItem.Image` is the `Name` of a descriptor in the same `.djson`'s `Images`; widgets use their own `Images` and `.ressources`. **Verified**: every non-empty `Image` in the corpus resolves that way (e.g. `UC-10/BlumAlerts.djson`, which has its own `.ressources`).

### Writing a descriptor

What the editor writes for a picture it adds (`src/model/edit-images.ts`, `src/model/image-file.ts`). The counts are over 1,238 distinct descriptors with an entry in public dashboards collected for this project (those of https://github.com/Blumlaut/simhub-dashes at `42aac46`, https://github.com/hakanuzunoglu/TWF-Dash at `e0843014`, `angelalonso/sysangel`, `Butzy79/adora-dash` and others); the examples named below can be re-checked in them.

- **Keys**, in this order: `Name`, `Extension`, `Modified`, `Optimized`, `Width`, `Height`, `Length`, `MD5`. **Verified**: the order of the descriptors that have all of them (747 `.png`, 24 `.jpg`), and of this repository's fixtures.
- `Modified` false and `Optimized` true. **Verified** that every descriptor in the dashboards saved by SimHub 9.12 and 9.13.3 among them has these; what SimHub does with the two is unknown (**assumed**: nothing that affects drawing).
- `MD5` is the MD5 of the entry's bytes, 32 lower-case hex digits. **Verified**: 1,237 of 1,238.
- `Extension` is `.png` or `.jpg` (**verified**; no `.jpeg` occurs, so the editor writes `.jpg` for any JPEG) and `.svg` (**guess**: no dashboard found holds an SVG).
- **PNG size**: `floor(pixels × 96 / dpi)` with the unrounded dpi of `pHYs` (pixels per metre × 0.0254). So a "96 dpi" PNG, 3780 px/m, is written one unit short: **verified**, e.g. `Butzy79/adora-dash`'s `AdoraDash.simhubdash`, `Central.djson`, `engine`, 256 × 256 px written 255 × 255; `chrono`, 200 px at 2835 px/m, written 266. A `pHYs` without the metre unit gives no dpi (**assumed**, the [PNG specification](https://www.w3.org/TR/png-3/#11pHYs)).
- **JPG size**: the same with the JFIF density. **Verified**: a unit of dots per inch (`bk_nurb01` in TK01's dashboard, 1331 × 610 at 94 dpi, written 1359 × 622), per centimetre (`Carbon-Fiber-Texture-1` in `angelalonso/sysangel`, 1084 × 737 at 118, written 347 × 236), and without one, or a zero one, the pixels (`RSC - 8x8 LED Matrix`, 680 × 680). **Assumed**: with no JFIF density the EXIF resolution counts, as [Windows Imaging Component](https://learn.microsoft.com/en-us/windows/win32/wic/-wic-native-image-format-metadata-queries) reads both; with both, JFIF's (**guess**).
- **EXIF orientation** is ignored: the descriptor is of the stored pixels and the editor draws them unturned. **Assumed**: WPF's [`BitmapImage`](https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.imaging.bitmapimage.rotation) does not apply it (turning is left to `Rotation`). **Verified** (owner screenshot of 26 December 2026, "Images"): a JPG saying to turn it is drawn unturned. Case: the `Images 2` screen of `fixtures/regression/`.
- **SVG size** (**guess**, all of it): its `width` and `height` in CSS px (96 to the inch, so already in the descriptor's unit), else its `viewBox`, else 300 × 150, rounded down. One of the two with a `viewBox` keeps the box's shape. SimHub draws SVG since 9.13.6 ("SVGs now work anywhere you can use an image… they stay sharp when you zoom in", [release notes](https://github.com/SHWotever/SimHub/releases/tag/9.13.6)). **Verified** (owner screenshot of 26 December 2026, "Images"): a PNG, a JPG, an SVG with `width` and `height` and one with a `viewBox` only are drawn, each with `AutoSize` at the size described here (80 × 40, 80 × 80 and 40 × 40), and the first SVG stretched to 240 × 240 is sharp. SimHub loads the descriptors without errors. Case: the `Images 2` screen of `fixtures/regression/`.
- **Open**: the 9.13.6 notes also say "Fixed 72 DPI images being added too large". No dashboard saved by 9.13.6 or later has been seen, so whether it now writes a 72 dpi image's pixels is unknown; the editor keeps the rule above, which the corpus verifies for older versions.

## Preview pictures

What the editor writes when a changed dashboard is exported (`src/model/preview-pictures.ts`; when and how: `docs/decisions/0030-preview-pictures.md`). The counts are over 152 dashboards with pictures: Revision Endurance, those of the repository named at the top, https://github.com/hakanuzunoglu/TWF-Dash at `e0843014`, https://github.com/angelalonso/sysangel at `98b51e0`, https://github.com/Butzy79/adora-dash at `38275b7` and a few others. "OpenDash" is [its notes on the format](https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/simhub-dash-format.md), "The gallery thumbnail".

- **The dashboard's own**, `<name>.djson.png`, is the screen `MainPreviewIndex` names: the first in-game screen, else the first idle one, else the first ("Changing the screens" in `simhub-item-model.md`). **Verified**, e.g. `TWF DASH.djson`: its index is 1 and the picture is that of `.01.png`, larger. SimHub's list shows it (**assumed**, OpenDash).
- **One per screen**, `<name>.djson.NN.png`, `NN` being the screen's place from `00`. SimHub 9.12.6 reads them nowhere (**assumed**, OpenDash).
- **Layer screens have none**, and the numbers skip them. **Verified**: 26 of the 27 background, foreground and overlay screens have none and 246 of the 247 others have one. E.g. `RSC - iRacing - Universal iRacing Dash` in `sysangel` has five screens, a background, a foreground and an overlay among them, and only `.00.png` and `.02.png`.
- **Size**: at most 300 high for the dashboard's and 100 for a screen's, the width in proportion and rounded, never enlarged. **Verified**: Revision Endurance, 1024 × 768, has 400 × 300 and 133 × 100; `Haltech UC-10`, 1920 × 720, 800 × 300 and 267 × 100; a 349 × 104 one in `sysangel` 349 × 104 and 336 × 100. OpenDash gives the same numbers. About a third of the dashboards higher than 300 have pictures at full size instead, `ControlCenter` in `sysangel` among them; what wrote those is unknown.
- **Widget files have none**: **verified** for all 246 widget files beside those dashboards. Dash Studio deletes a widget's `.png` when it saves (**assumed**, OpenDash, `CleanDir`). The editor leaves a widget's pictures out when it redraws the dashboard's.
- **A `<name>.djson.jpg`** would be shown instead of the `.png` (**assumed**, OpenDash; no dashboard found has one), so it is left out too.
- **Time stamps**: SimHub keeps its scaled copy of the dashboard's picture by the file's time (**assumed**, OpenDash), so the package's entries carry the time of the export.

## Fonts

- `TextItem.Font` names a font by the typographic family in its name table (name ID 16) when it has one, else by its family (name ID 1). **Assumed**; it matches the corpus for `JetBrains Mono` (`Revision Endurance`) and `New X Digital tfb` (`UC-10`, `IC-7`).
- The name `TextItem.Font` uses is not always one in the name table. **Verified**: `UC-10/_SHFonts/D-DINCondensed-Bold.ttf` has family `D-DIN Condensed` (ID 1), subfamily `DINCondensed-Bold` and no ID 16, yet `UC-10` and `IC-7` items use `"Font": "D-DIN DINCondensed"`.
- **Assumed**: for a legacy face with neither a typographic family (ID 16) nor a WWS family (ID 21), derive a weight-stretch-style (WWS) alias from ID 1 and ID 2. Drop a trailing regular term from the subfamily, append the remaining subfamily unless already present in the family, then remove at most one term each for style, stretch and weight, in that order. Match whole tokens split by spaces, dots, hyphens or underscores. Use the rightmost match within a pattern group, with italic before oblique and more specific stretch and weight patterns before their generic forms (e.g. `Extra Condensed` before `Condensed`). For `D-DIN Condensed` + `DINCondensed-Bold`, strip `Condensed` and `Bold` to obtain `D-DIN DINCondensed`, retaining `DINCondensed` as one word. Sources: [WPF delegates `FamilyNames` to DirectWrite](https://github.com/dotnet/wpf/blob/36778ab62f9092bb2233bcf6973509985a57aac8/src/Microsoft.DotNet.Wpf/src/DirectWriteForwarder/CPP/DWriteWrapper/FontFamily.cpp), [DirectWrite’s WWS family model](https://learn.microsoft.com/en-us/windows/win32/directwrite/font-selection#weight-stretch-style-font-family-model) (e.g. `Arial Narrow` groups under `Arial`), [OpenType name IDs](https://learn.microsoft.com/en-us/typography/opentype/spec/name#name-ids), and [Wine’s compatible DirectWrite name differentiation](https://github.com/wine-mirror/wine/blob/20985bcfce5fe4721ede1617a1a3c0ad67b40b07/dlls/dwrite/font.c#L4160) for the token rule. Microsoft documents the family model, not the exact legacy tokenizer. The editor keeps existing name-table matches ahead of aliases, and registers derived faces with their [OS/2 width class](https://learn.microsoft.com/en-us/typography/opentype/spec/os2#uswidthclass), weight and style for CSS matching.
- A font packed in `_SHFonts/` is used by SimHub, after a restart. **Verified** by the owner ([#204](https://github.com/y-lohse/simhub-dash-editor/issues/204)) and by the owner's screenshots of `fixtures/to-confirm/` in Turret Road ([#105](https://github.com/y-lohse/simhub-dash-editor/pull/105)). The older screenshot "03 Text fonts and wrapping" shows a default sans instead: SimHub had probably not been restarted (**guess**).
- **Variable fonts.** Public dashboards pack them: `JetBrainsMono-VariableFont_wght.ttf` in `Revision Endurance` (**verified**), with `Bold` on some texts. **Verified** (owner screenshot of 26 December 2026, "Google fonts"): SimHub draws their weights: `Oxanium-VariableFont_wght.ttf` without `FontWeight` is Regular, and `ExtraLight` and `Bold` differ from it, although WPF has no support for variable fonts ([dotnet/wpf#7758](https://github.com/dotnet/wpf/issues/7758)).
- **Families of Google Fonts whose name has a width or weight word** are named without it, by the rule above: `Barlow Condensed` is `Barlow`, `Archivo Black` is `Archivo`, `Black Ops One` is `Ops One`. **Assumed** beyond the two cases seen (`D-DIN DINCondensed` in the corpus, and `Stint`, above). Where a font's width or weight class says "normal" although its name does not, the editor takes the name's (**assumed**, from Wine's code named above).
- SimHub knows a font only by that shortened name. **Verified** (owner screenshot of 26 December 2026, "Google fonts"): with `_SHFonts/StintUltraCondensed-Regular.ttf` (name ID 1 `Stint Ultra Condensed`), `"Font": "Stint"` draws it and `"Font": "Stint Ultra Condensed"` draws a default sans. **Assumed** for every font whose family name has words that the shortened name leaves out. The editor draws such a name in the fallback font and warns with the name SimHub knows.
- **Verified** (owner screenshot of 26 December 2026, "Google fonts"): a weight the font lacks is drawn thickened (`Bold` on a font with a Regular face only).
- A licence text next to the `.djson` does not hinder the import. **Verified**: `fixtures/to-confirm/` holds `OFL.txt`, and the owner loaded it ([#105](https://github.com/y-lohse/simhub-dash-editor/pull/105)).
- `TextItem.Font` is matched against the dashboard's fonts without regard to case. **Assumed**: Windows font family names ignore case.
- A `TextItem.Font` that names no font in `_SHFonts/` uses a font installed on the PC. **Assumed**: `Porsche 992 GT3 Cup` items use `Arial` (98 items) and `Idle Screen.simhubdash` items use `Segoe UI` (16) and `Global User Interface` (2, a WPF composite font), standard Windows fonts that neither bundles. The editor cannot know the PC's fonts, so it draws these with the browser's `sans-serif` font and a warning.
- `TextItem.FontWeight` holds a WPF `FontWeights` name, compared without regard to case, or a whole number 1–999 (an OpenType weight). The names map to weights: `Thin` 100, `ExtraLight`/`UltraLight` 200, `Light` 300, `Normal`/`Regular` 400, `Medium` 500, `DemiBold`/`SemiBold` 600, `Bold` 700, `ExtraBold`/`UltraBold` 800, `Black`/`Heavy` 900, `ExtraBlack`/`UltraBlack` 950. **Verified** that the corpus values are such names: `Thin`, `Medium` (`UC-10`, `IC-7`), `Bold` (`Revision Endurance`, `Porsche 992 GT3 Cup`). **Assumed** that SimHub reads them with WPF's `FontWeightConverter`; the names, numbers and parsing are in WPF's source (`FontWeights.cs`, `FontWeightStringToKnownWeight`, github.com/dotnet/wpf).
- `TextItem.FontStyle` holds `Normal`, `Italic` or `Oblique`, compared without regard to case. **Assumed** from WPF's `FontStyles.cs` (`FontStyleStringToKnownStyle`); no corpus item sets it.
- `FontWeight` and `FontStyle` select a face of the family by its weight (OS/2 `usWeightClass`, or the range of a variable font's `wght` axis) and its italic/oblique flag (OS/2 `fsSelection`). **Assumed**: the editor leaves this to the browser's CSS font matching, which may differ from WPF's for a weight between two faces. `Revision Endurance` bundles `JetBrains Mono` as two variable fonts (`wght` 100–800), upright and italic, and its items use `Normal` and `Bold`.

## A new dashboard

What the editor writes for a dashboard made from nothing (`src/model/new-dashboard.ts`): `<name>/<name>.djson` and `<name>/<name>.djson.metadata`, nothing else. **Verified** (owner, SimHub, 26 December 2026, described): `fixtures/to-confirm/new-dashboard.simhubdash`, made this way and then renamed, is listed by its title, "New dashboard é (renamed)", not by its folder, and opens as one empty blue screen. Sources are dashboards saved by SimHub 9.13.3, the newest found in public repositories with the files SimHub itself wrote:

- **A**: https://github.com/DevilDogTG/SimHub.Dashboard.SystemMonitor at `1238150adefc`, `src/System Monitor/`.
- **B**: https://github.com/DevilDogTG/SimHub.Dashboards.TruckerInfomation at `b13dfbb403ae`, `src/Trucker Information/`.

- **Root keys**, in this order: `DashboardDebugManager`, `Version` (2), `Id` (a new GUID), `BaseHeight`, `BaseWidth`, `BackgroundColor` (`#FF000000`), `Screens`, `SnapToGrid`, `HideLabels`, `ShowForeground`, `ForegroundOpacity`, `ShowBackground`, `BackgroundOpacity`, `ShowBoundingRectangles`, `GridSize`, `Images` (empty), `Metadata`, `ShowOnScreenControls`, `IsOverlay`, `EnableClickThroughOverlay`, `EnableOnDashboardMessaging`, `UseStrictJSIsolation`, `UseStrictJSIsolationWarning`. **Verified** that SimHub writes these, in this order, with these types (A; B has `Variables` before them, which A leaves out, having no variables).
- **Root values** are the editor's choice where they only set up Dash Studio's own view (A and B differ there). `DashboardDebugManager` is `{}` (**assumed**: `Revision Endurance`'s widgets write that). `UseStrictJSIsolation` is true and its warning false (**assumed**, [OpenDash's notes](https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/simhub-dash-format.md): otherwise Dash Studio shows a "legacy Javascript isolation" banner; A and B, older dashboards saved again, have them the other way round).
- **Metadata** keys, in this order: `SettingsBuilder`, `ScreenCount`, `InGameScreensIndexs`, `IdleScreensIndexs`, `MainPreviewIndex`, `IsOverlay`, `OverlaySizeWarning`, `MetadataVersion` (2), `EnableOnDashboardMessaging`, `PitScreensIndexs`, `PreferredTouchMode`, `SimHubVersion`, `Category`, `Title`, `Description`, `Author`, `Width`, `Height`, `DashboardVersion`. **Verified** (A, B). The sidecar writes `Category`, `Description`, `Author` and `SettingsBuilder.Prefix` as `null` when unset; the copy inside the `.djson` leaves them out (**verified**, A). `SimHubVersion` is `9.13.3`, the version whose layout this is; `OverlaySizeWarning` is false (**assumed**: SimHub works it out when it saves).
- **The screen**: `RenderingSkip`, `Name` (`Main`), `InGameScreen`, `IdleScreen`, `PitScreen` (all three true), `ScreenId` (a new GUID), `AllowOverlays`, `IsForegroundLayer`, `IsOverlayLayer`, `OverlayTriggerExpression`, `ScreenEnabledExpression`, `OverlayMaxDuration`, `OverlayMinDuration`, `IsBackgroundLayer`, `BackgroundColor`, `Items`, `MinimumRefreshIntervalMS`. **Verified** order and types (A, B). `BackgroundColor` is `#00FFFFFF`, so that the dashboard's background is seen: **assumed** that SimHub draws the dashboard's colour under a transparent screen ("Drawing" in `simhub-item-model.md`).
- **Pictures** are added when it is exported ("Preview pictures"). **Verified** (owner, SimHub, 26 December 2026, described): a dashboard without pictures is listed without a preview image.
- **The name** names the folder and the file, so the editor refuses what Windows cannot take ([Naming files](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file)): `< > : " / \ | ? *`, control characters, a trailing dot or space, and the device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`, also with an extension). It also refuses a leading dot (a hidden file, which the editor leaves alone in the user's folder) and more than 80 characters, to stay within Windows' path length.

## Widget files

What the editor writes when widget files are created, renamed, duplicated and deleted (`src/model/edit-widgets.ts`). Editor policy unless marked; why: `docs/decisions/0026-managing-widgets.md`.

- **A new widget** is a `.djson` with the keys of a new dashboard, without `Metadata.Title` and without a `.metadata` file. **Verified** (`fixtures/revision-endurance/`) that widgets lack both.
- **Files that belong to it** are those whose name starts with `<name>.djson.`: `.metadata`, `.ressources`, `.carclasses`, `.png`, `.NN.png` and any other ("File layout"). They are renamed, copied and deleted with it.
- **Renaming** writes the new name in the `FileName` of every `WidgetItem` naming the file, compared without regard to case.
- **A duplicate** is named `<name> 2`, or the next number that is free. Its dashboard `Id`, its screens' `ScreenId` and its items' `Sid`, `Id` and `WidgetUniqueInstanceId` are new; its screens use each other as layers as the original's do. **Assumed** that SimHub wants these unique, as for copied items ("Names and ids on items" in `simhub-item-model.md`).
- **A missing file**: the items naming a deleted widget keep `FileName`.

## The editor's own file

`dash-editor.json`, directly in the dashboard's folder, holds what the editor needs and SimHub has no place for (`src/app/editor-file.ts`; why: `docs/decisions/0045-the-editors-own-file.md`). It is no part of SimHub's format, and is there only when it has something to hold.

```json
{
  "version": 1,
  "guides": {
    "My dash.djson": {
      "<ScreenId>": { "x": [100, 400], "y": [240] }
    }
  }
}
```

- `guides`: for each `.djson` and screen, the lines placed to align items, in dashboard pixels: `x` the vertical ones, `y` the horizontal ones, in ascending order. Files are sorted by name; screens are in the file's order, and only those with guides are listed.
- A screen whose `ScreenId` is missing or repeated in its file is named `#` and its place, counted from 1: `#2`. A `ScreenId` that itself starts with `#` is written with one more, so the two cannot be mistaken for each other.
- Any other key is kept as it is.
- SimHub imports a dashboard that has the file. **Assumed**: a licence text in the same place does not hinder it ("Fonts"). It also keeps the file when it saves and exports the dashboard (**guess**). `fixtures/to-confirm/` has one to check both.

## Dashboard settings

| Setting | `.djson` | `.djson.metadata` |
|---|---|---|
| Name | `Metadata.Title` | `Title` |
| Author | `Metadata.Author` | `Author` |
| Description | `Metadata.Description` | `Description` |
| Width, height | `BaseWidth`, `BaseHeight` and `Metadata.Width`, `Metadata.Height` | `Width`, `Height` |
| Background colour | `BackgroundColor` | none |

A widget `.djson` has no sidecar, so only its own keys change.

**Renaming changes the title only.** The folder, the file names and so the sidecars, pictures and `WidgetItem.FileName` stay. SimHub's list shows the title from the `.metadata` (**verified**, "A new dashboard"), and it remembers the dashboard a display shows by its path, spelling included (**assumed**, OpenDash's notes, "A folder written into a running SimHub is listed two seconds later" and "A dashboard is reopened by the spelling of its folder"), so a renamed folder would lose that and import as a second dashboard.
