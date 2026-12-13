# 0003 — Support only the current .djson format

**Context.** SimHub exports before 9.9 used Json.NET reference tracking (`$id`, `$ref`, `$values`) and sometimes inline base64 images. Exports since 9.9 use plain arrays and a `.ressources` sidecar for images.

**Decision.** Import and export the current format only. Legacy files are rejected with a clear message (re-saving them in a recent SimHub converts them).

**Rejected.** Supporting both: extra parsing complexity for files users can convert themselves in seconds.
