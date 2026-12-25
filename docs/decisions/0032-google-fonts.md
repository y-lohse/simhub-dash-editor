# 0032 — Font files from Google's own repository

**Context.** Fonts come from Google Fonts only, and travel with the dashboard as `.ttf` files in `_SHFonts/`. Google's web service gives browsers `.woff2`. Two other places allow use from another site (checked on 25 December 2026): Fontsource on jsDelivr, and the `google/fonts` repository on GitHub. How SimHub finds a font by name is in `docs/format/package.md`, "Fonts".

**Decision.**

- **The files are those of `google/fonts`**, from `raw.githubusercontent.com`, unchanged. `METADATA.pb` beside them names the files, weights and italics of a family. jsDelivr's copy of that repository is no use: it refuses some files (`Buda-Light.ttf`: 403, "Package size exceeded").
  - Accented letters: a file has every letter the font has. Fontsource splits a font by script, so `é` and `ő` are in two files of the same family and weight.
  - Size: half of the static files are under about 130 KB, and variable ones under about 240 KB for all weights. Chinese and Japanese fonts reach tens of MB; the tab says so of a font over 5 MB.
  - Static or variable: 1,396 of the families are static, 573 are variable only. A variable font is packed as it is.
- **Variable fonts are taken although WPF has no support for them** ([dotnet/wpf#7758](https://github.com/dotnet/wpf/issues/7758), open). Public dashboards made in SimHub pack them and set `Bold` on their texts. Which weights SimHub then draws is a case in `fixtures/to-confirm/`. If it draws only one, the static files must come from elsewhere, for these families only.
- **The list of families and the samples are Fontsource's**: one answer of 0.5 MB with the kind and licence of each family, and one small `.woff2` per family for its name and digits. The repository has no such list. Symbol fonts are left out.
- **`Font` gets the name SimHub looks up,** not the one Google shows: "Barlow Condensed" is written `Barlow`. Lists show both. If the dashboard has two families that SimHub joins under one name (Barlow and Barlow Condensed), each is written by its own name, and the list warns.
- **Weights write the settings that exist,** `FontWeight` and `FontStyle`. The chooser only decides which files are there.
- **The licence text comes along,** as `<family> OFL.txt` (`LICENSE.txt` for Apache, `UFL.txt` for Ubuntu) beside the dashboard, and goes with the last file of the family. Condition 2 of the Open Font License asks for the notice and the licence in each copy and allows a text file; section 4a of the Apache License asks for a copy too. A few folders of the repository have no such file; then only the font's own notice comes along.
- **All files are fetched before anything changes.** A file that fails, or a chooser that is closed, leaves the dashboard as it was. Adding, changing weights and applying to a text are one edit each.
- **Nothing goes over the network while the chooser is closed.** The browser, not the app, keeps answers for later.
- **Answers are data.** Ids, file names and scripts must match a strict pattern before they become part of an address; a font must start as TrueType and be readable before it is packed; names are shown as text and cleaned as image names are (0025).
- **Fonts are listed by the family in the files,** from the files, as images are (0025). Uses are counted in settings and in formulas. Deleting leaves the names, unlike deleting an image: the PC may have the font.

**Rejected.**

- Fontsource's `.ttf` files: static for every family, but one file per script. The second file of a weight would be a second face with the same names.
- Joining Fontsource's files, or making static files out of variable ones, in the browser: about 700 KB of WebAssembly (`harfbuzz-subset.wasm`), and a changed font may not keep a name its licence reserves (Open Font License, condition 3).
- Google's CSS service: `.woff2` only for browsers.
- An own copy of the list in the editor: it would be out of date, and the chooser needs the network anyway.
