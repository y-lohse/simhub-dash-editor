# 0002 — The dashboard model is lossless

**Context.** Users will import existing dashboards, edit them and export them back. SimHub's format is undocumented and has many properties and item types we don't support yet.

**Decision.** Import keeps every property and item, typed where we understand it and carried raw where we don't. Export writes unknown data back unchanged. A round-trip test on the committed dashboards in `fixtures/` (import → export → import) enforces this.

**Rejected.** Typing only what we support and dropping the rest: simpler, but editing a dashboard in our tool would silently destroy parts of it.
