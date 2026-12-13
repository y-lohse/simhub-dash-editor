# 0001 — Render dashboards with Canvas 2D

**Context.** The renderer must imitate SimHub's WPF output (text layout, borders, rotation), stay isolated from the app's styling, produce screenshots easily, and later support editing.

**Decision.** Draw dashboards on a Canvas 2D context, with our own text layout. Editing chrome (selection, handles, guides) will live in a separate layer above the canvas.

**Rejected.**
- HTML/CSS elements: risk of CSS side effects from the app, and browser text layout we can't fully control.
- SVG: free hit testing, but no native text wrapping (only via `foreignObject`, i.e. HTML again) and unreliable vertical text alignment.

**Consequences.** We own text layout and hit testing. Every SimHub item is a rotated rectangle or ellipse, so hit testing stays simple.
