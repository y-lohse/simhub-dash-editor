# Dashboard package and folder layout

How a dashboard's files are laid out on disk and inside a `.simhubdash`. Item-level format: `simhub-item-model.md`.

Corpus evidence below refers to `simhub-dash/Revision Endurance/` (https://github.com/y-lohse/simhub-dash): `Revision Endurance.simhubdash` (exported by SimHub 9.10.15, per its `.metadata`) and `source/` (the same dashboard's folder as stored in that repo).

- `.simhubdash` is a zip containing one folder named after the dashboard; the main dashboard is `<folder>/<folder>.djson`. **Verified**: every entry of `Revision Endurance.simhubdash` starts with `Revision Endurance\`, and the main file is `Revision Endurance\Revision Endurance.djson`.
- Zip entry names use `\` as the path separator. **Verified**: same file (e.g. `Revision Endurance\_SHFonts\JetBrainsMono-VariableFont_wght.ttf`).
- Sidecars sit next to their `.djson` and are named `<name>.djson.<suffix>`: `.metadata` (JSON), `.ressources` (a zip of images), `.carclasses` (JSON), `.png` (thumbnail), `.NN.png` (one preview per screen). **Verified**: all present for `Revision Endurance.djson` in the package; `.ressources` opens as a zip of `.png` files; `.metadata` has `ScreenCount: 2` and there are `.00.png` and `.01.png`.
- Only the main dashboard has a `.metadata`, `.ressources` and thumbnail; widget `.djson` files may have a `.carclasses`. **Assumed**, consistent with the corpus: of the five `.djson` files, only `Revision Endurance.djson` has those; `Setting.djson` and `Timing Row.djson` have a `.carclasses`. Used as the fallback to find the main dashboard when the folder was renamed (`source/`).
- A `.carclasses` can exist without its `.djson`. **Verified**: `AMS2 GT3.djson.carclasses` has no `AMS2 GT3.djson`. Kept as an uninterpreted file.
- Fonts are `_SHFonts/*.ttf`. **Verified**: two `.ttf` files under `_SHFonts\` in the package.
- Packages may contain other folders, e.g. `JavascriptExtensions/`. **Verified**: `Revision Endurance\JavascriptExtensions\sample.js`. Kept as uninterpreted files.
- `_Backups/` in a dashboard folder holds older copies of the main `.djson` and is not part of an export. **Assumed**: `source/_Backups/` holds `Revision Endurance_b1.djson` … `_b5.djson`, and the exported package has no `_Backups` entry.
