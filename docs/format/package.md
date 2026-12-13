# Dashboard package and folder layout

How a dashboard's files are laid out on disk and inside a `.simhubdash`. Item-level format: `simhub-item-model.md`.

Corpus evidence below refers to:
- `simhub-dash/Revision Endurance/` (https://github.com/y-lohse/simhub-dash): `Revision Endurance.simhubdash` (exported by SimHub 9.10.15, per its `.metadata`) and `source/` (the same dashboard's folder as stored in that repo).
- `simhub-dashes/` (https://github.com/Blumlaut/simhub-dashes): the folders `ADU5`, `IC-7`, `Porsche 992 GT3`, `Porsche 992 GT3 Cup`, `UC-10`, which the repo's `mklinks.bat` junctions into `C:\Program Files (x86)\SimHub\DashTemplates\`, so they are real SimHub dashboard folders; and `Idle Screen.simhubdash`.
- `DahlDesignDDU/` (https://github.com/andreasdahl1987/DahlDesignDash, folder `DahlDesignDDUDev`, as fetched by `npm run corpus`).

- `.simhubdash` is a zip containing one folder. **Verified**: every entry of `Revision Endurance.simhubdash` starts with `Revision Endurance\`, every entry of `Idle Screen.simhubdash` with `Button Hub\`.
- The `.simhubdash` file name need not match the folder inside it. **Verified**: `Idle Screen.simhubdash` contains `Button Hub\Button Hub.djson`.
- The main dashboard is usually `<folder>/<folder>.djson`, but not always, even in a folder SimHub itself uses. **Verified**: in `UC-10/` the main dashboard is `Haltech UC-10.djson` (the one with `.metadata`, thumbnail and screen previews); `source/` holds `Revision Endurance.djson`. The other corpus folders (`ADU5`, `IC-7`, both Porsche folders, and the folders inside both packages) match.
- Zip entry names use `\` as the path separator. **Verified**: both packages (e.g. `Revision Endurance\_SHFonts\JetBrainsMono-VariableFont_wght.ttf`).
- Sidecars sit next to their `.djson` and are named `<name>.djson.<suffix>`: `.metadata` (JSON), `.ressources` (a zip of images), `.carclasses` (JSON), `.png` (thumbnail), `.NN.png` (one preview per screen). **Verified**: all present for `Revision Endurance.djson` in the package; its `.ressources` opens as a zip of `.png` files (so does `UC-10/BlumAlerts.djson.ressources`); its `.metadata` has `ScreenCount: 2` and there are `.00.png` and `.01.png`.
- Only the main dashboard has a `.metadata`, a thumbnail and screen previews. **Assumed**, consistent with all seven corpus dashboards: each has exactly one `.metadata`, on the `.djson` that also has the `.png` and `.NN.png` files. Used to find the main dashboard when it isn't named after its folder (`UC-10/`, `source/`).
- Widget `.djson` files can have their own `.ressources` and `.carclasses`. **Verified**: `UC-10/BlumAlerts.djson.ressources`, `UC-10/HeroWidgets.djson.ressources`, `Porsche 992 GT3/BrakeBias.djson.ressources`; `source/Setting.djson.carclasses`, `source/Timing Row.djson.carclasses`.
- A `.carclasses` can exist without its `.djson`. **Verified**: `AMS2 GT3.djson.carclasses` has no `AMS2 GT3.djson`. Kept as an uninterpreted file.
- Fonts are `_SHFonts/*.ttf`. **Verified**: two `.ttf` files under `_SHFonts\` in `Revision Endurance.simhubdash`, one in `Idle Screen.simhubdash`.
- Packages may contain other folders, e.g. `JavascriptExtensions/`. **Verified**: `Revision Endurance\JavascriptExtensions\sample.js`, `Button Hub\JavascriptExtensions\sample.js`. Kept as uninterpreted files.
- `_Backups/` in a dashboard folder holds older copies of the main `.djson` and is not part of an export. **Assumed**: `source/_Backups/` holds `Revision Endurance_b1.djson` … `_b5.djson`, and the exported package has no `_Backups` entry.
- A dashboard folder can ship a current-format main `.djson` whose `WidgetItem`s reference widget files in the legacy format (Json.NET `$id`/`$values`, decision 0003). **Verified**: `DahlDesignDDU/DahlDesignDDU.djson` is current; 24 of its folder's `.djson` files are legacy, and its `WidgetItem`s reference some of them (`offtrack.djson`, `pit exit.djson`, `warning led.djson`, …). That SimHub loads and renders legacy widgets from a current main is **assumed**: the folder is published for use, but this was not checked in SimHub. Re-saving the main dashboard does not necessarily convert its widgets: this folder's main is in the current format while these widgets are still legacy.
- `WidgetItem.FileName` is a file name in the dashboard folder, extension included. **Verified**: every `FileName` in the corpus (e.g. `BlumAlerts.djson` in `UC-10/Haltech UC-10.djson`) names a top-level `.djson` of its folder (ignoring case, see the next bullet). Widgets can use widgets (`Porsche 992 GT3 Cup/CommonItems.djson` uses `BrakeBias.djson`).
- `WidgetItem.FileName` is matched without regard to case. **Assumed**: SimHub runs on Windows, whose file system ignores case; `DahlDesignDDU.djson` uses `brake and throttle.djson`, and the folder has only `Brake and throttle.djson`.

## Images

- Each `Images[]` descriptor names its `.ressources` entry `<Name><Extension>`, and `Length` is that entry's size in bytes. **Verified**: every descriptor of every current-format `.djson` in the corpus resolves that way with a matching `Length`, and no `.ressources` holds an entry without a descriptor.
- `ImageItem.Image` is the `Name` of a descriptor in the same `.djson`'s `Images`; widgets use their own `Images` and `.ressources`. **Verified**: every non-empty `Image` in the corpus resolves that way (e.g. `UC-10/BlumAlerts.djson`, which has its own `.ressources`). A `Name` may itself end in an extension: `DahlDesignDDU/adjust.djson` has `Name` `S curve white.jpg`, `Extension` `.jpg`, entry `S curve white.jpg.jpg`, and items showing `S curve white.jpg`.

## Fonts

- `TextItem.Font` names a font by the typographic family in its name table (name ID 16) when it has one, else by its family (name ID 1). **Assumed**; it matches the corpus for `JetBrains Mono` (`Revision Endurance`), `New X Digital tfb` (`UC-10`, `IC-7`) and `Droid Sans` (`DahlDesignDDU`).
- The name `TextItem.Font` uses is not always one in the name table. **Verified**: `UC-10/_SHFonts/D-DINCondensed-Bold.ttf` has family `D-DIN Condensed` (ID 1), subfamily `DINCondensed-Bold` and no ID 16, yet `UC-10` and `IC-7` items use `"Font": "D-DIN DINCondensed"`. How WPF derives that name is unknown (see the note on Condensed/Narrow families in `simhub-item-model.md`).
