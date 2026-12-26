# 0038 — Drawing a text's shadow

**Context.** SimHub shadows a text with WPF's `DropShadowEffect`, over the text as a whole (#180). A canvas shadow is cast by each drawing call, ignores the transform, and always comes with the thing that casts it.

**Decision.**

- The text is drawn on an offscreen surface, and that surface past the canvas's edge with its shadow offset back, so that only the shadow lands. The text is then drawn as without a shadow. Overlapping characters cast one shadow, and none lies over another character.
- The offset and blur are converted to canvas pixels from the context's transform, so the shadow follows zoom and rotation.
- The values are WPF's, from its source: a standard deviation of a third of the radius, the colour in linear light, and no alpha (`docs/format/simhub-item-model.md`, "Text shadow").

**Rejected.**

- A canvas shadow on each `fillText`: the shadow of one equal-width character falls over its neighbour.
- A `drop-shadow` filter instead of `shadowBlur`: it needs the same surface, and a context property the renderer does not otherwise use.

**Consequences.** A shadowed text costs one surface per draw, no larger than its box and the blur around it.
