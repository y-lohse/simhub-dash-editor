# 0004 — NCalc bindings only

**Context.** SimHub bindings can be written in NCalc or JavaScript (`"Interpreter": 1`).

**Decision.** The editor authors and evaluates NCalc only. JavaScript bindings found in imported dashboards are preserved (see 0002) and shown as unsupported, never evaluated.

**Rejected.** Supporting JavaScript: a second language to emulate (SimHub's `$prop` API, extensions, isolation modes) for a feature the owner does not use.
