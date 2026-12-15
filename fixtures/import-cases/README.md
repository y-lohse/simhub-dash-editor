# Import cases

A small dashboard folder authored by us for the import and export round-trip tests (`src/model/*.fixtures.test.ts`). It covers package structure, not drawing, so it is never loaded into SimHub. Its key encodings are copied from Revision Endurance, except the `DialGaugeItem`'s: its `$type` is SimHub's (seen in the dashboards pinned in `docs/format`), and its keys are the shared drawable keys plus `Value`/`Minimum`/`Maximum`, written by us. The editor keeps that item as opaque data, so what SimHub does with the keys doesn't matter here. The image is the repo's own `src/renderer/test-fixtures/image-4x2.png`.

- The main dashboard `Main dash.djson` is not named after its folder `Import cases/`. It is found by its `.metadata`.
- `Outer widget.djson` has its own `.ressources` with one image, and uses `Inner widget.djson`: a widget used by a widget.
- `Inner widget.djson` has an empty 22-byte `.ressources` and `"Images": []`. It uses `Missing widget.djson`, which does not exist.
- `Main dash.djson` holds a `DialGaugeItem`, an item type the editor keeps without understanding it.

Never edit these files without updating the tests: `.gitattributes` keeps Git from converting their line endings (the `.metadata` uses CRLF, like SimHub's).
