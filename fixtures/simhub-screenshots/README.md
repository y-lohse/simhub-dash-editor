Screenshots taken by the repo owner in SimHub 9.x (Dash Studio preview window, WPF renderer). They are the evidence that `docs/format/` cites for **verified** facts.

The `00`–`13` files show the former feature-test dashboard. That is `fixtures/feature-test/feature-test.djson` at commit `2bbe079`, removed in #54. `NN` is the screen's index in it. Every case they show is now in `fixtures/regression/` or `fixtures/to-confirm/` under the same label, except the cases #54 moved to unit tests or dropped. The settings of those are in that commit.

They were compressed and downscaled on the way: about 810 px wide for the 1280 × 720 base, so roughly 0.63 px per base px. On some, the SimHub window title bar covers the top row of labels.

They are visual references for comparing our renderer with SimHub by eye, NOT pixel baselines. In this batch the bundled Turret Road font was not drawn (`docs/format/package.md`, "Fonts").
