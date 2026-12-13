# 0005 — How the model keeps dashboards lossless

**Context.** Decision 0002 says import keeps everything and export writes back what it did not understand. This record says how the types in `src/model/dashboard.ts` do that, so import (#6), export (#7) and the renderer agree.

**Decision.**

- **The model is the file's JSON, typed.** Every SimHub object (dashboard, screen, item, binding, `BorderStyle`, `TextPadding`, variable, image descriptor, metadata) is held as the object `JSON.parse` produced, under SimHub's own key names. The types declare only the keys we understand. Every other key is still on that runtime object, undeclared, and export writes it back as it was. It survives for two reasons: import hands over the parsed object itself (narrowed by a type guard, not copied field by field into a new one), and edits copy with spread (`{ ...props, Left: 3 }`), which keeps every key and its order. There is no separate "raw remainder". Because nothing beyond SimHub's keys is declared, a misspelt key (`Opactiy`) fails to compile. SimHub itself ignores that mistake silently.
- **Key order comes for free.** JavaScript keeps string keys in insertion order, so an object parsed from the file keeps the file's order, `$type` first included. Export writes keys in object order, and new keys go at the end. The exception is integer-like keys (`"0"`), which JavaScript moves to the front. SimHub's format has none (see `docs/format/simhub-item-model.md`), so import should report one as a warning rather than us keeping an order list for every object.
- **Every SimHub key is optional,** except the ones that classify an object (`$type` on items, `Mode` on bindings). SimHub omits keys that hold their default, and we don't know every default, so "absent" is a normal state, not an error.
- **Polymorphic objects are classified once, at import.** Items and bindings are wrapped as `{ kind, props }`. `kind` is a TypeScript discriminant (`'TextItem'`, `'Formula'`, …) and `props` is the SimHub object above. Only the classifying key decides the kind. An item with a missing or unknown `$type`, or a binding with a missing or unknown `Mode`, becomes `kind: 'Opaque'` with its JSON untouched, and import reports a warning. Opaque objects are never interpreted, only written back. Children of an opaque item stay raw JSON inside it.
- **A declared key holding the wrong JSON type never changes a classification.** This applies to every object, wrapped or not (dashboard, screen, item, binding, `BorderStyle`, `Formula`, …).
  - `null` counts as a wrong type unless the declaration includes `null` (the metadata strings, which SimHub writes as `null`).
  - Import removes the key from the object, so the declared types hold. It reports a warning and records the key, its value, the object's location and the key it followed, so export can put it back where it was.
  - Everyone else sees the key as absent: the renderer falls back to the default or reports a missing value. So `"Font": null` leaves a `TextItem` drawn, with a warning, and a bad `Screen` or dashboard key does not stop the load.
  - The record's TypeScript shape is added by import (#6), which is its first real use.
- **Containers hold model nodes.** `Layer.Childrens`, `GroupItem.Childrens` and `Screen.Items` hold `Item` wrappers. Every `Bindings` map holds `Binding` wrappers, at three levels: the item's own `Bindings`, `BorderStyle.Bindings` and `TextPadding.Bindings`. Export unwraps all of them recursively.
- **Defaults live outside the data.** `src/model/defaults.ts` has SimHub's defaults per object type, only where a source is recorded in `docs/format/`. The renderer asks `effective(props, defaults, key)`. Nothing ever writes a default into `props`, so export writes only what the file had (plus what the user changed).
- **Colours stay strings** in `props`, exactly as written. `parseColor` reads `#AARRGGBB` into channels when needed; `formatColor` writes one back for a changed value.
- **Lossless means JSON-equal, not byte-equal.** Number formatting (`99.0` becomes `99`), whitespace and zip compression are not preserved; string contents, including `\r\n` inside expressions, are.
- **Package files we don't interpret** (thumbnails, previews, `.carclasses`, …) are kept as bytes, and export writes their content back unchanged. Their paths are stored `/`-separated and relative to the dashboard folder. Export (#7) applies the separator and folder prefix used inside a `.simhubdash` ("Package layout" in `docs/format/simhub-item-model.md`).

**Rejected.**

- A camelCase domain model plus a raw remainder and a key-order list per object: a mapping layer in both directions for every property, with order bookkeeping JavaScript already does.
- Declaring undeclared keys with an index signature (`[key: string]: unknown`) on every type: it turns off TypeScript's excess-property check, so misspelt keys compile, which is exactly SimHub's silent failure. It buys nothing for losslessness, which comes from the runtime object, not from the declaration.
- Discriminating items directly on `$type` without a wrapper: an opaque item's `$type` is an arbitrary string, which defeats TypeScript's narrowing on the known ones.
- Making an item `Opaque` because one of its keys has the wrong type: one bad value would hide the whole item from the render.
- Filling defaults in at import: export could no longer tell a default the file wrote from one it omitted.
