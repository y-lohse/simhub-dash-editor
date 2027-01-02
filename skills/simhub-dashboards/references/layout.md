# Lay out for a glance

Start with the physical display and viewing distance. A 1280 × 720 image filling a monitor can hide a problem on a wheel. As a first sketch at that resolution, try 160–220 px type for gear, 80–110 for speed or delta, 40–56 for secondary numbers, 24–32 for labels. Start with 24 px outer clearance, 12 between related boxes and twice that between clusters. Scale with the shorter side, then judge the actual picture at display size. These are starting points, not SimHub rules.

1. Reserve space for the widest plausible values, including signs, units, decimals, reverse and warning text. A font size isn't a box height. Check ascenders and descenders, border widths and padding. Use separate items for a small unit and a large number.
2. Place the outer anchors of a row. Use `align` on siblings for the common edge or middle, then `distribute` horizontally on three or more to space them. Align a single item to its container with `centre` (horizontal) or `middle` (vertical). Group related boxes and align the group instead of adding offsets to each child.
3. Align the content too. A centred TextItem can still draw at the left. Look up the stored choice with `simdash reference TextItem HorizontalAlignment`. For changing digits, keep the decimal point steady with a right edge and a font with equal-width digits.
4. Check the live extremes. Alignment works on written boxes, not where a formula puts them. Stacking can reposition children when one disappears. A later opaque item can hide a correct one. Inspect the whole screen, not just a crop.

Watch font warnings: a fallback can fit where the real font clips. Prefer a family already bundled in the dashboard. For a new font use a licensed TTF and its family name, not the filename. SimHub may need restarting to pick it up (see `docs/format/package.md`, Fonts).
