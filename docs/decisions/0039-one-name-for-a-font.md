# 0039 — A font is written by the one name SimHub knows

**Context.** 0032 had the editor write each of two families that SimHub joins under one name (Barlow and Barlow Condensed) by its own name. SimHub does not know the longer name: it draws a default sans (`docs/format/package.md`, "Fonts").

**Decision.** `Font` gets the shortened name for both, and the list warns that a text may be drawn with either. A text that names a font by the longer name is drawn in the fallback font, with a warning that gives the name to use. This replaces that sentence of 0032; the rest of it stands.

**Rejected.** Writing the longer name, which never draws in SimHub. Rewriting the names in an opened dashboard: an unedited dashboard exports unchanged. Renaming the font files' own name tables: a changed font may not keep a name its licence reserves (0032).
