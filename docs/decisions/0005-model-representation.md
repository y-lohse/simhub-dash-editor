# 0005 — How the model keeps dashboards lossless

**Context.** Decision 0002 says import keeps everything and export writes back what it did not understand. This record says how the types in `src/model/dashboard.ts` do that, so import (#6), export (#7) and the renderer agree.

**Decision.**

- **The model is the file's JSON, typed.** Every SimHub object (dashboard, screen, item, binding, `BorderStyle`, `TextPadding`, variable, image descriptor, metadata) is held as the object `JSON.parse` produced, under SimHub's own key names. Keys we understand are declared with their type; every other key stays on the same object, typed `unknown`, and is written back as it was. There is no separate "raw remainder".
- **Key order comes for free.** JavaScript keeps string keys in insertion order, so an object parsed from the file keeps the file's order, `$type` first included. Export writes keys in object order and appends new keys at the end. The exception is integer-like keys (`"0"`), which JavaScript moves to the front; SimHub's format has none (see `docs/format/simhub-item-model.md`), so import should report one as a warning rather than us carrying an order list for every object.
- **Every SimHub key is optional,** except the ones that classify an object (`$type` on items, `Mode` on bindings). SimHub omits keys that hold their default and we don't know every default, so "absent" is a normal state, not an error.
- **Polymorphic objects are classified once, at import.** Items and bindings are wrapped as `{ kind, props }`: `kind` is a TypeScript discriminant (`'TextItem'`, `'Formula'`, …) and `props` is the SimHub object above. Anything import cannot classify — an unknown `$type`, an unknown `Mode`, or a typed key holding the wrong JSON type — becomes `kind: 'Opaque'` with its JSON untouched, and import reports a warning. Opaque objects are never interpreted, only written back. Children of an opaque item stay raw JSON inside it.
- **Containers hold model nodes.** `Layer.Childrens`, `GroupItem.Childrens` and `Screen.Items` hold `Item` wrappers, so export unwraps them recursively.
- **Defaults live outside the data.** `src/model/defaults.ts` has SimHub's defaults per object type, only where a source is recorded in `docs/format/`. The renderer asks `effective(props, defaults, key)`; nothing ever writes a default into `props`, so export writes only what the file had (plus what the user changed).
- **Colours stay strings** in `props`, exactly as written. `parseColor` reads `#AARRGGBB` into channels when needed; `formatColor` writes one back for a changed value.
- **Lossless means JSON-equal, not byte-equal.** Number formatting (`99.0` becomes `99`), whitespace and zip compression are not preserved; string contents, including `\r\n` inside expressions, are.
- **Package files we don't interpret** (thumbnails, previews, `.carclasses`, …) are kept as bytes and written back unchanged.

**Rejected.**

- A camelCase domain model plus a raw remainder and a key-order list per object: a mapping layer in both directions for every property, with order bookkeeping JavaScript already does.
- Discriminating items directly on `$type` without a wrapper: an opaque item's `$type` is an arbitrary string, which defeats TypeScript's narrowing on the known ones.
- Filling defaults in at import: export could no longer tell a default the file wrote from one it omitted.
