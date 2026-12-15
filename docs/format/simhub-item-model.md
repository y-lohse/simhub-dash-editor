# SimHub DashStudio item model — editor scope reference

**Status of these facts:** everything below is **assumed** — taken from the sources listed, not yet verified by this project — unless marked **verified**. OpenDash's notes are themselves verified against decompiled SimHub 9.12.6 and a test VM, so they are the strongest source. When this project verifies or contradicts a fact, mark it inline as **verified** (with how) or correct it.

Sources (Dec 2026):
- OpenDash `docs/research/simhub-dash-format.md` + `packages/generator/src/model.ts` (MIT, verified against decompiled SimHub 9.12.6 and a Windows test VM) — https://github.com/xorob0/OpenDash
- SimHub wiki, Dash Studio Bindings — https://github.com/SHWotever/SimHub/wiki/Dash-Studio---Bindings
- OESimRacing toolbox transcription (SimHub 9.11.22) — https://oesimracing.com/simhub/custom-dash
- Owner SimHub screenshots of `fixtures/feature-test/` (SimHub 9.x, Dash Studio preview, WPF renderer) — `fixtures/feature-test/simhub-screenshots/`; see "Seen in SimHub" below.

## File format essentials
- `.simhubdash` = zip of a folder: `<name>.djson` (scene graph JSON), `.djson.metadata`, `.djson.ressources` (zip of images), `.djson.png` thumbnail, `_SHFonts/*.ttf`, extra `.djson` widgets.
- Items are polymorphic: `"$type": "SimHub.Plugins.OutputPlugins.GraphicalDash.Models.<X>, SimHub.Plugins"` — must be the FIRST key.
- Colours `#AARRGGBB` (alpha first). Layout absolute: `Left`, `Top`, `Width`, `Height` in base-resolution px (`BaseWidth`/`BaseHeight`); SimHub scales to the display.
- Dashboard → `Screens[]` → `Items[]`; `Layer` holds `Childrens[]` with absolute coords.
- SimHub watches `DashTemplates/` — a folder written there is listed ~2 s later (no restart). Fonts need a restart.

## Bindings
```json
"Bindings": {
  "Text": { "Formula": { "Expression": "format([SpeedKmh],'0')" }, "FormatString": "0", "Mode": 2 },
  "BackgroundColor": { "Formula": { "Expression": "[Rpms]/[MaxRpm]" },
     "StartColor": "#FF00FF00", "StartColorValue": 0, "EndColor": "#FFFF0000", "EndColorValue": 1,
     "EnableMiddleColor": false, "Mode": 4 }
}
```
- Mode 2 = formula; Mode 4 = formula → colour gradient (Color properties only).
- Target = CLR property name resolved by reflection. **Misspelt target = silent no-op.**
- Bindable types: `string`, `int`, `double`, `bool`, `Color`, `Brush`. **Enums are not bindable** (FontWeight, alignment, wrapping).
- `Font`, `CharWidth` are marked NoBinding (work if hand-written; treat as unsupported).
- Sub-objects with their own `Bindings`: `BorderStyle` (BorderColor, BorderTop/Bottom/Left/Right, Radius*), `TextPadding` (Padding*). Item-level `BorderColor` does nothing.
- Evaluated every frame (10 Hz free, up to 60 Hz licensed). `Visible` evaluated first; hidden items skip other bindings.
- Throwing binding → empty/unchanged, logged once, muted 30 s. Infinity into a number throws.
- NCalc dispatches on name AND arity; wrong arity = silent empty result.

## Common properties (DrawableItem — every item)
| Property | Type | Bindable | Notes |
|---|---|---|---|
| Left, Top, Width, Height | double | ✅ | absolute px |
| Rotation | double | ✅ | degrees clockwise about centre (**verified**, see "Drawing" and "Seen in SimHub" below) |
| Visible | bool | ✅ | |
| Opacity | double | ✅ | 0–100 (50 and 0 **verified**, see "Seen in SimHub") |
| BackgroundColor | Color | ✅ (+gradient) | painted behind content |
| BlinkEnabled / BlinkDelay / BlinkPhasisInverted | bool / int / bool | ✅ | half-period ms, default 250. `int` is **assumed** (OpenDash); the corpus writes `BlinkDelay` as `800.0`, like a double |
| BorderStyle.* | sub-object | ✅ | colour, per-side widths, per-corner radii |
| Name, IsFreezed, RenderingSkip, MinimumRefreshIntervalMS | — | — | editor/perf |

## Item types
| Type | Specific properties (bindable unless noted) | Editor need |
|---|---|---|
| **TextItem** | Text (+FormatString), TextColor, FontSize, Font (no-bind), FontWeight/FontStyle/HAlign/VAlign/wrap (enums, static), TextPadding.*, UseMonospacedText + CharWidth/SpecialCharsWidth/SpecialChars | core |
| **RectangleItem** | BorderStyle (radii → rounded rects/pills) | core |
| **EllipseItem** | FillColor, EllipseColor (stroke), EllipseThickness | core |
| **ImageItem** | Image (name of embedded asset, string → swappable by binding), AutoSize/AutoSizeScale. Stretches to box. No tint. | core |
| **Layer** | Visible/Opacity/Blink for the group (its Rotation is ignored, see Layers below); Repetitions + RepeatTopOffset/RepeatLeftOffset, children use `repeatindex()` | core (group + repeater) |
| **LinearGaugeItem** | Value, Minimum, Maximum, GaugeColor, AlternateGaugeColor, UseAlternateStyle; orientation, alignment, Steps (segments), optional GaugeImage | core |
| **WidgetItem** | FileName (another .djson), InitialScreenIndex (bound = live page switch), Variables passed in | phase 2 (components) |
| **ChartItem** | CurrentValue, ChartEnabled, LineColor; Min/Max, PointsCount | phase 2 |
| **ImageFromFileItem / ImageFromUrlItem** | ImagePath / ImageUrl (string) | phase 2 |
| **DialGaugeItem**, Arc gauge, Shift light, LEDs (IntegratedLedItem), Outlined text, Toggle image, Linear gradient (GradientItem), GroupItem (stacking layout), Button | not yet mapped in detail | later / mostly replicable with core items |
| RadarItem, GeneratedStaticMapItem, dynamic map, ETS2 map, WebPage, Video, Media cover, Screen capture | game-data/system driven | placeholder box only |

## Dashboard-level
- **Screens**: name, roles (InGame/Idle/Pit), `ScreenEnabledExpression`, background colour. Navigation via NextScreen/PreviousScreen actions.
- **Dashboard variables**: named NCalc values `[variable.X]`, evaluated in order each frame; self-reference reads last frame's value (stateful); `EvaluateBeforeScreenRoles`, `EvaluateOnlyOnce`.
- Images: `Images[]` descriptors (Name, Extension, Width, Height, Length, MD5) + bytes in `.ressources` zip.
- Fonts: single family name per item, no fallback, no letter-spacing. Avoid family names containing Condensed/Narrow/etc. (WPF folds them).

## Serialisation details the model relies on
"Corpus" below means `Revision Endurance/source/` in https://github.com/y-lohse/simhub-dash at commit `19c9597` (written by SimHub 9.10.15; five `.djson` files, 92 items).

- **Verified** (corpus, all 92 items): `$type` is the first key of every item. The root object of a `.djson` has no `$type`.
- **Verified** (corpus, every object in every `.djson` and the `.metadata`): no key is integer-like (`"0"`, `"12"`), so JavaScript's object key order equals the file's.
- **Verified** (corpus): SimHub 9.10.15 omits some default-valued keys and writes others. Omitted unless non-default: `Opacity` (absent on all 92 items), `BlinkEnabled` (present only as `true`), `BlinkDelay` (present only as `800.0`), `IsFreezed` (present only as `true`), `FontWeight` (present only as `"Bold"`). Always written (on every item that has them): `Visible`, `BlinkPhasisInverted`, `RenderingSkip`, `MinimumRefreshIntervalMS`, `Repetitions` (`0` on every layer). So absence of a key is read as "default" (**assumed**, consistent with the samples), and presence does not mean "non-default".
- **Verified** (corpus): doubles are written with a decimal point (`"FontSize": 99.0`), ints without (`"BorderTop": 2`). `JSON.parse` cannot keep that difference. **Assumed**: SimHub (Json.NET) reads `99` into a double property; OpenDash writes whole numbers that way and its packages load.
- **Verified** (corpus, 12 layers): a `Layer` has no `Left`/`Top`/`Width`/`Height`/`BackgroundColor`.
- **Verified** (corpus, `Revision Endurance.djson`, item `stint`): `GradientItem.Color` is a WPF brush serialised as an object, e.g. `{"LinearGradientBrush": {"@StartPoint": "0.6,0", "@EndPoint": "1,0", "@Opacity": "0.65…", "LinearGradientBrush.GradientStops": {"GradientStop": [{"@Color": "#FF0EBD42", "@Offset": "0"}, …]}}}`.
- **Verified** (corpus): `GroupItem` carries `ChildsPositioning`, `ChildsPositioningAlignment`, `ChildAlignmentHorizontal`, `ChildAlignmentVertical` (numbers), `GroupPadding`, `ChildsMargin` (objects, `{}` in every sample) and `Childrens`.
- **Verified** (corpus): the `<name>.djson.metadata` sidecar is a JSON object with the same keys as the dashboard's `Metadata` plus `Category`, `Description`, `Author` (all `null` there). Widget `.djson` files have no `.metadata` sidecar; some have a `.carclasses` (`Setting`, `Timing Row`) and some have no sidecar at all (`Brake Indicator`, `Tyre Indicator`). A `.carclasses` can exist without a matching `.djson` (`AMS2 GT3.djson.carclasses`).
- **Verified** (corpus, `Revision Endurance.simhubdash`): package layout — zip entry names are prefixed with the folder name and use `\` as separator (`Revision Endurance\_SHFonts\JetBrainsMono-VariableFont_wght.ttf`). The package also holds files outside the listed sidecars (`JavascriptExtensions\sample.js`).
- **Verified** (corpus): binding keys seen are `Formula`, `Mode` (always `2` there) and `FormatString`; `BorderStyle` holds its own `Bindings` (`BorderColor`).
- **Verified** (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/03 Text fonts and wrapping.jpg): `TextWrapping: 2` wraps at word boundaries, and a TextItem without the key does not wrap. **Verified** (decompile, see "TextItem layout"): `TextItem.TextWrapping` is the WPF `TextWrapping` enum written as a number (`WrapWithOverflow` 0, `NoWrap` 1, `Wrap` 2). The corpus only has `2`, on three items of `Porsche 992 GT3 Cup/Porsche 992 GT3 Cup.djson`; OpenDash's serialiser writes the names (`"Wrap"`/`"NoWrap"`) instead, which Json.NET also reads for an enum.
- **Verified** (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/03 Text fonts and wrapping.jpg): `"FontStyle": "Italic"` is read (Arial items are drawn italic). Source of the encoding: OpenDash notes, a SimHub 9.9.5 `TextItem` quoted in full. No corpus item has `FontStyle`. `FontWeight` takes WPF weight names; the corpus has `"Thin"`, `"Medium"` and `"Bold"`.
- **Verified** (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/02 Text alignment and padding.jpg): `TextPadding` is an object with `PaddingTop`, `PaddingBottom`, `PaddingLeft`, `PaddingRight` (each side moves the text by its value). Source of the encoding: OpenDash `serialize.ts`; no corpus item has `TextPadding`.
- **Verified** (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/07 Layer repetitions.jpg): a repeating `Layer` reads `Repetitions` as the number of extra copies (3 draws 4 copies), `RepeatTopOffset` and `RepeatLeftOffset`. Every repeating case also writes `PrepareRepetitions: true` (from OpenDash `serialize.ts`); what it does is still not known. Every corpus layer has `Repetitions: 0` and none of the other keys.
- **Verified** (corpus, 10 `GroupItem`s): `ChildsPositioning`, `ChildsPositioningAlignment`, `ChildAlignmentHorizontal` and `ChildAlignmentVertical` are `0` in every sample, and `GroupPadding`/`ChildsMargin` are `{}`; no other value has been seen in SimHub output.
- **Verified** (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/09 GroupItem stacking.jpg) and (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/10 GroupItem child alignment.jpg): every case of both layout screens matches the enums and maths below within the screenshots' ±2 base px, including both quirks (Stretch `Left` = `P.Left + M.Bottom`; vertical alignment 2 subtracts `M.Bottom` twice), the hidden child being skipped, and centring ignoring `GroupPadding`. Source of the numbers (decompile, see below; Json.NET writes an enum as its number, as the corpus shows): the `GroupItem` layout enums are
  - `ChildsPositioning` (enum `ChildsPositioning`): `Absolute` 0, `Vertical` 1, `Horizontal` 2, `Stretch` 3;
  - `ChildsPositioningAlignment` (enum `ChildsAlignment`): `LeftOrTop` 0, `Center` 1, `RightOrBottom` 2;
  - `ChildAlignmentHorizontal` (enum `ChildHorizontalAlignment`): `Absolute` 0, `Left` 1, `Center` 2, `Right` 3, `Stretch` 4;
  - `ChildAlignmentVertical` (enum `ChildVerticalAlignment`): `Absolute` 0, `Top` 1, `Center` 2, `Bottom` 3, `Stretch` 4;
  - `GroupPadding` is a `PaddingStyle` (`PaddingTop`, `PaddingBottom`, `PaddingLeft`, `PaddingRight`, int) and `ChildsMargin` a `MarginStyle` (`MarginTop`, `MarginBottom`, `MarginLeft`, `MarginRight`, int).
- **Verified** (screenshots above; maths from the decompile, `GroupItem.UpdateChildPositions` and the methods it calls): a layout is computed by the model, which overwrites the children's `Left`/`Top` (and `Width`/`Height` when stretching); it runs when the group gets its dashboard (`OnOwnerChanged`) and when the group or a child moves. With `ChildsPositioning` 0 nothing is changed. Otherwise only visible children that are not `Layer`s are placed, in file order. With `W`/`H` the group's size, `P` = `GroupPadding`, `M` = `ChildsMargin`:
  - Vertical (1): children are stacked top to bottom, each taking `M.Top + Height + M.Bottom`. The stack starts at `P.Top` (alignment 0), `(H − stack) / 2` (1) or `H − stack − P.Bottom − M.Bottom` (2; `M.Bottom` is subtracted twice). Each child's `Top` is its slot start + `M.Top`. `ChildAlignmentHorizontal` sets `Left`: 0 keeps it, 1 `M.Left + P.Left`, 2 `W/2 − Width/2`, 3 `W − Width − M.Right − P.Right`, 4 `Left = M.Left + P.Left` and `Width = W − P.Left − P.Right − M.Left − M.Right`.
  - Horizontal (2): the same across, with `Left`/`Width`, `P.Left`/`P.Right` and `M.Left`/`M.Right`; the start for alignment 2 is `W − stack − P.Right` (no extra margin). `ChildAlignmentVertical` sets `Top` the same way as above (0 keeps it, 1 top, 2 centre, 3 bottom, 4 stretch).
  - Stretch (3): every child gets `Width = W − P.Left − P.Right − M.Left − M.Right`, `Height = H − P.Top − P.Bottom − M.Top − M.Bottom`, `Top = P.Top + M.Top` and `Left = P.Left + M.Bottom` (the code adds `MarginBottom`, not `MarginLeft`).
  - Centring a child (`ChildAlignmentHorizontal`/`ChildAlignmentVertical` 2: `W/2 − Width/2`, `H/2 − Height/2`) ignores both `GroupPadding` and `ChildsMargin`. Centring the stack (`ChildsPositioningAlignment` 1) ignores only `GroupPadding`: the margins still count in the stack size and in each child's offset. `ChildAlignmentHorizontal` only applies to vertical stacking and `ChildAlignmentVertical` only to horizontal stacking (Dash Studio greys out the other one).
  - **Assumed** (decompile, same methods): a value outside the enums is not an error. Each `switch` has no `default` case, so an unknown `ChildsPositioning` places nothing, an unknown `ChildsPositioningAlignment` starts the stack at 0, and an unknown `ChildAlignmentHorizontal`/`ChildAlignmentVertical` leaves the child's own `Left`/`Top` (and size). Json.NET reads any number into an enum; the corpus and fixture have none outside.
  - **Assumed**: a `Layer` inside a `GroupItem` adds no offset there either, so its children are placed relative to the group, like the group's other children. Neither the fixture nor the corpus (every `.djson` of every corpus folder and `.simhubdash`, `_Backups` excluded) has a layer inside a group.
- **Verified** (decompile, `TextItem` and `GroupItem`): `TextPadding` and `GroupPadding` are both a `PaddingStyle`, and `PaddingStyle` and `MarginStyle` derive from `SubPropertyBindingBase`, as `BorderStyle` does, so the model reads a `Bindings` map in each of them like in `BorderStyle`.
- **Verified** (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/02 Text alignment and padding.jpg) and (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/12 Linear gauge.jpg): `TextItem` `HorizontalAlignment`/`VerticalAlignment` 0/1/2 = left-top/centre/right-bottom; `LinearGaugeItem` `GaugeOrientation` 0 horizontal / 1 vertical; `GaugeAlignment` 0/1/2 = `LeftOrBottom`/`Center`/`RightOrTop`, so on a vertical gauge 0 fills from the bottom. Sources of the names: OpenDash `model.ts`/`serialize.ts` and the decompile.
- "Decompile" in this section means SimHub 9.12.6's `SimHub.Plugins.dll` as committed in OpenDash (`plugin/lib/SimHub.Plugins.dll`, commit `69d5b55`, sha256 `272b163bbb1821b36516d95a77f43ee4b62576df2fc2e6ae0d24b7158b275b12`), decompiled to C# with `ilspycmd -p` (types `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GroupItem`, `ContainerItemBase`, the enums above and `…Models.SubProperties.Shared.BorderSize.PaddingStyle`/`MarginStyle`). The `GroupItem stacking` and `GroupItem child alignment` screens of `fixtures/feature-test/` check it (verified above).

### Defaults of omitted keys
Only these are in `src/model/defaults.ts`; any other omitted key has an unknown default.

| Key | Default | Status and source |
|---|---|---|
| `Opacity` | 100 | **verified** — items without the key are drawn opaque (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/00 Shared properties.jpg); source: OpenDash notes, decompiled `ShouldSerialize*` |
| `BlinkDelay` | 250 | **assumed** — same |
| `TextItem.CharWidth` | 40 | **assumed** — same |
| `TextItem.SpecialCharsWidth` | 20 | **assumed** — same |
| `TextItem.FontWeight`, `TextItem.FontStyle` | `Normal` | **verified** for Arial: without the keys it is drawn upright, not bold (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/03 Text fonts and wrapping.jpg); WPF's default for both |
| `Rotation` | 0 | **verified** — items without the key are drawn upright (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/00 Shared properties.jpg); source: OpenDash `serialize.ts` |
| `BlinkEnabled`, `BlinkPhasisInverted` | false | **assumed** — OpenDash writes them only when true; corpus writes `BlinkEnabled` only as `true` |
| `Layer.Repetitions`, `Layer.RepeatLeftOffset` | 0 | `RepeatLeftOffset` **verified**: copies without the key stay in one column (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/07 Layer repetitions.jpg). `Repetitions` **assumed** — OpenDash writes it only when repeating |
| `Layer.RepeatTopOffset` | 30 | **verified** — copies without the key are 30 px apart (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/07 Layer repetitions.jpg) |
| `ImageItem.AutoSizeScale` | 1 | **verified** — `AutoSize` true without the key draws the image at its own size (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/05 Images.jpg) |
| `BorderStyle` widths and radii | 0 | **verified** — decompile (see "Background and BorderStyle"): `int` fields without initialiser |
| `BorderStyle.BorderColor` | `#FFFFFFFF` | **verified** — decompile: initialised to `Colors.White`, and `ShouldSerializeBorderColor` omits it when white |
| `GroupItem.ChildsPositioning`, `ChildsPositioningAlignment`, `ChildAlignmentHorizontal`, `ChildAlignmentVertical` | 0 | **assumed** — decompile (`GroupItem`): enum backing fields without initialiser, so 0 (`Absolute`, `LeftOrTop`, `Absolute`, `Absolute`); every corpus and fixture group writes all four |
| `GroupPadding`, `ChildsMargin` sides (`Padding*`, `Margin*`) | 0 | **verified** — the feature-test groups written `{}` lay out as with 0 (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/09 GroupItem stacking.jpg) (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/10 GroupItem child alignment.jpg); decompile: `int` fields without initialiser |
| `BackgroundColor` (drawable items) | `#00FFFFFF` | **verified** — decompile: `DrawableItem.BackgroundColor` initialised to `Colors.Transparent` |
| `TextItem.Text` | none: nothing is drawn | **verified** — decompile (see "TextItem layout"): `string` without initialiser, so `null` |
| `TextItem.TextColor` | `#FFFFFFFF` | **verified** — decompile: initialised to `Colors.White` |
| `TextItem.FontSize` | 20 | **verified** — decompile: initialised to `20.0` (Dash Studio gives new items 50 through `SetDesignerDefaults`, and writes it) |
| `TextItem.HorizontalAlignment`, `TextItem.VerticalAlignment` | 0 | **verified** — decompile: WPF enums without initialiser, so `Left`/`Top` |
| `TextItem.TextWrapping` | 1 (`NoWrap`) | **verified** — decompile: initialised to `(TextWrapping)1`, and `ShouldSerializeTextWrapping` omits 1; a TextItem without the key does not wrap (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/03 Text fonts and wrapping.jpg) |
| `TextItem.ShadowDepth`, `TextItem.ShadowBlur` | 0 | **verified** — decompile: `int` without initialiser |
| `TextPadding.Padding*` | 0 | **verified** — decompile: `int` fields of `PaddingStyle` without initialiser |

Not included because the sources disagree: `TextItem.SpecialChars` — OpenDash's notes say `.,:`, its serialiser says SimHub 9.12.6's default is `.,:;`. **Verified** that the default holds `.` and `:` (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/04 Monospaced text.jpg); `,` and `;` are not tested.

Not included because no source records it: `Visible`. Every one of the 1,290 items in the corpus (the `.djson` files of every corpus folder, `_Backups` excluded, and of `Idle Screen.simhubdash`) writes it, and OpenDash's serialiser always writes it too, so its default never shows.

## Drawing
"Thumbnail" below means `Revision Endurance.djson.png` (400 × 300, written by SimHub for the 1024 × 768 `Main` screen) in the corpus.

- **Verified** (thumbnail): items are drawn in file order, so a later item is drawn over an earlier one. In the `Gear` GroupItem, the `gear` text (`N`, child 1) shows over the opaque `bg` rectangle (`#FFD9D9D9`, child 0). In the `stints view` Layer, the `stint` GradientItem (child 1) shows over the opaque `timeline bg` rectangle (`#FF1D1D1D`, child 0), and in the `DRS` Layer the `DRS` image (child 1) shows over `DRS bg` (child 0). This covers `Layer` and `GroupItem` children. **Verified** for a screen's top-level `Items` too: the ellipse (item 2) covers the rectangle (item 1) (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/01 Rectangle and Ellipse.jpg).
- **Verified** (thumbnail and `Revision Endurance.djson.ressources`): `Rotation` turns an item about its centre. Two images are not symmetric top to bottom, and the thumbnail shows both upside down, so the rotation is applied:
  - `rear aero` (ImageItem, box 782, 462, 156 × 36, `Rotation` 180) draws `spoiler.png`, whose two posts hang below the wing. In the thumbnail the posts stand above the wing.
  - `spoiler` (ImageItem, box 740, 131, 240 × 35, `Rotation` 180) draws `bumper.png`, a U whose ends rise at the top and whose slots are near the bottom. In the thumbnail the ends hang down and the slots are near the top.

  Both are drawn inside their own boxes (`rear aero` below the engine). Turned about the top-left corner, `rear aero` would cover 626–782 × 426–462, where the thumbnail shows only the timing table. The direction is **verified**: positive angles turn clockwise, negative ones anticlockwise, about the centre (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/00 Shared properties.jpg).
- **Verified** (thumbnail): a `GroupItem` child's `Left`/`Top` are relative to the group (with `ChildsPositioning` 0), unlike a `Layer` child's. The `Gear` GroupItem is at 522, 1; its `bg` child (`#FFD9D9D9`, the only item of that colour) is at 0, 0, 153 × 242. The thumbnail is `#D9D9D9` at base 530, 200 and 660, 230, which lie inside the group's box and outside the box `bg` would have at 0, 0 on the screen.
- **Layers.** "Decompile" here means SimHub 9.12.6's `SimHub.Plugins.dll`, as committed in OpenDash (`plugin/lib/SimHub.Plugins.dll`, commit `69d5b55`, sha256 `272b163b…`), read by this project with `dnfile`/`dncil` (IL and custom attributes) and `strings` (the BAML resources `outputplugins/graphicaldash/render/controlstemplates.baml` and `themes/generic.baml`, whose structure is inferred from the order of their strings). None of it is seen in SimHub's output: no corpus layer (every `.djson` of every corpus folder and `.simhubdash`, `_Backups` excluded) has `Opacity`, `Rotation` or `BlinkEnabled`, and every one has `Repetitions` `0`.
  - **Verified** (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/06 Layers.jpg): a layer adds no box and no offset; its children are drawn at their own coordinates. Decompile: A `Layer` is drawn by a `LayerPresenter`, whose template places each child on an `Owner.BaseWidth` × `Owner.BaseHeight` canvas at the child's `CanvasLeft`/`CanvasTop`, and `Layer.CanvasLeft`/`CanvasTop` return 0.
  - **Verified** (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/06 Layers.jpg): a hidden layer hides its visible child, and a hidden child of a visible layer is hidden. Decompile: Each item in a presenter, a nested `Layer` included, binds its visibility to its own `VisibleEx`, and a collapsed WPF element hides its subtree. What collapses a top-level layer was not traced. `Layer` overrides `VisibleEx` as `Repeated + 1 > 0 ? base.VisibleEx : false`, where `Repeated` is the property behind the JSON key `Repetitions` (extra copies), so a layer whose `Repetitions` is −1 or less is hidden too.
  - **Assumed** (decompile): a layer's `Rotation` is ignored; its children still turn by their own. `Rotation` is applied only by `ControlHost` (a `RotateTransform` bound to `DataContext.Rotation`), and a layer is drawn by a `LayerPresenter`, not a `ControlHost`. `Layer` overrides `Rotation` with `[Browsable(false)]`, which hides it from SimHub's property panel, as it does `Left`, `Top`, `Width`, `Height` and `BackgroundColor`. The Layer template in `controlstemplates.baml` does bind a `RenderTransform`, but that is `DrawableItem.RenderTransform`: a `SkewTransform` from `SkewAngleX`/`SkewAngleY`, null when both are 0, and `Layer` returns 0 for both, so it never turns or skews a layer.
  - **Verified** (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/06 Layers.jpg): a layer's `Opacity` fades the layer as a whole and multiplies with its children's own: with layer `Opacity` 50, where the second child overlaps the first only the second shows, at 50 % (`#2060E0` over black → 17,48,112); a child with `Opacity` 50 shows at 25 %. Decompile: The layer's template binds the presenter's `Opacity` to `OpacityEx`; `Layer` does not override `Opacity`. WPF applies a container's `Opacity` to its children composited together, so overlapping children do not show through each other.
- **Assumed**: `Opacity` outside 0–100 is clamped, as WPF clamps `UIElement.Opacity` to 0–1. The corpus has two `Opacity` values, both inside the range: 50 (`Porsche 992 GT3 Cup/CommonItems.djson`, `FAKE_ICONS`) and 25 (`Idle Screen.simhubdash`).
- **Verified** (thumbnail and `Revision Endurance.djson.ressources`): consistent with `BackgroundColor` being painted behind an image ("Seen in SimHub" below). `engine`, `spoiler`, `bumper` and `ssuepsnion` are black outside the car part's shape and transparent inside it, and every ImageItem showing them has a grey `BackgroundColor` (`#FF808080`, bound to a damage colour). The thumbnail shows each part as a grey shape on the black screen, so the background shows through the transparent pixels and the black pixels cover it.
- **ImageItem sizing with `AutoSize`.** **Verified** (corpus, `Revision Endurance.djson`, the only corpus file with `AutoSize: true`): SimHub writes such an item's `Width`/`Height` as its image descriptor's `Width`/`Height` (see `package.md`, "Images") times `AutoSizeScale`, not the PNG's pixel size times it. The four items showing `ssuepsnion` (168 × 658 px at 72 dpi, described as 223 × 877; named `suspension`, `supension`, `suspersion`, `suspension`) have scale 0.06 and are 13.38 × 52.62; `engine` (424 × 306 px, described as 565 × 407) with scale 0.14 is 79.1 × 56.98. **Assumed**: SimHub also draws the image at that size, so the editor sizes an `AutoSize` image by the descriptor's `Width`/`Height`, and by the image's pixels, with a warning, when the descriptor lacks them. That `AutoSize` replaces the written box is verified ("Seen in SimHub" below); the screenshot's image has the same pixel and described size, so it cannot tell the two apart.
- **Assumed**: an `AutoSize` ImageItem turns about the centre of the box it is drawn in (image size × scale), as every item turns about the centre of its box. The screenshot's rotated images all have `AutoSize` false; the corpus's rotated `AutoSize` items (the four `ssuepsnion` ones, ±90) are too small in the thumbnail to tell.
- **Assumed**: an ImageItem whose `Image` is empty or absent draws only its background and border. Three corpus items do: two `ImageItem`s in `UC-10/Haltech UC-10.djson` and `UC-10/DoubleHeroWidget.djson`, and `UC-10`'s `BACKGROUND`, whose `Image` is set by a JavaScript binding. The editor warns about them.
- `ImageItem.AutoSize` is written on all 117 corpus ImageItems (the `.djson` files of every corpus folder, `_Backups` excluded), so its default is unknown; without it the editor stretches the image and warns.
- **Assumed**: the dashboard's `BackgroundColor` is painted first and the screen's `BackgroundColor` over it. Every dashboard and screen in the corpus uses `#FF000000`, so the order cannot be seen.
- `Screen.Background` holds an image name. **Assumed** to be a background image of the screen: it is set on 11 corpus screens (`UC-10` screens 2–5, `IC-7` screens 4–10); all 7 `IC-7` values and 1 of the 4 `UC-10` values (`classic1280x480`) are the `Name` of an `Images` descriptor of the same `.djson`.

## Background and BorderStyle

Sources:
- **Decompile**: `plugin/lib/SimHub.Plugins.dll` committed in OpenDash at `69d5b55` (SimHub 9.12.6 per OpenDash's notes; sha256 `272b163b…5b12`). C# decompiled with `ilspycmd -p`; the XAML resources `themes/generic.baml` and `outputplugins/graphicaldash/render/controlstemplates.baml` decompiled with `ICSharpCode.BamlDecompiler` 9.0 (.NET Framework 4.8 reference assemblies to resolve WPF types).
- **WPF**: `Border.cs` in https://github.com/dotnet/wpf (`src/Microsoft.DotNet.Wpf/src/PresentationFramework/System/Windows/Controls/Border.cs`).

Facts:
- **Verified** (decompile, `controlstemplates.baml`): every item type the model knows except `Layer` is drawn inside a `ControlHost` (TextItem through its two text templates, GroupItem through `GroupBase`). A `Layer` template has none, so a layer has no background or border.
- **Verified** (decompile, `ControlHost` template in `generic.baml`): an item is drawn as
  1. a WPF `Border` of the item's `Width` × `Height` with `Background` = `BackgroundColor` and `CornerRadius` = the radii, and no border thickness: the background covers the whole box, under the border band too;
  2. inside it, the item's content, clipped (`ClipToBounds`) to the box minus the border widths but laid out over the whole box (a margin of the widths, cancelled by a negative margin): a border hides the edge of the content, it does not move it;
  3. over both, a second `Border` of the same size with `BorderThickness` = the widths, `BorderBrush` = `BorderColor` and `CornerRadius` = the radii, collapsed when every width is 0.
  
  Each of the two `Border`s takes the item's opacity.
- **Verified** (decompile, `ControlHost.UpdateMask`): when any radius is above 0 (`BorderStyle.UseRadius`), the whole item gets an opacity mask: a `Border` with the same radii and widths, filled and bordered black. Background, content and border are therefore clipped to the border's outer shape (below).
- **Verified** (decompile, class `…SubProperties.Shared.BorderSize.BorderStyle`): `CornerRadius` is `(RadiusTopLeft, RadiusTopRight, RadiusBottomRight, RadiusBottomLeft)` and `Border` is `Thickness(BorderLeft, BorderTop, BorderRight, BorderBottom)`. The widths and radii are `int`.
- **Verified** (WPF, `ArrangeOverride`): the border band lies inside the element's bounds, from each edge inwards by that side's width. Consistent with the Porsche thumbnail (`Porsche 992 GT3 Cup.djson.png`, 780 × 300 for 1820 × 700): the left edge of `TyreWidget.djson`'s orange `RectangleItem15` (widget at `Left` 698, so x 299 in the thumbnail) is at x 299; a band centred on the edge would start at x 297.
- **Verified** (WPF, `Radii` and `GenerateGeometry`): a radius is measured on the centre line of the band, and each corner is a quarter ellipse:
  - the outer edge's corner is `radius + width / 2` wide, using the left or right width, and `radius + width / 2` tall, using the top or bottom width; it is square when the radius is 0;
  - the inner edge (the box minus the widths) has corners `max(0, radius − width / 2)` wide and tall in the same way;
  - when two corners of a side would overlap, that side is shared between them in proportion to their sizes, for each side separately: a 100 × 20 box with all radii 100 becomes an ellipse, not a pill.
  
  The band is the outer shape minus the inner one. Consistent with the Porsche thumbnail: `RectangleItem15` (box 420 × 220, `BorderTop` 50, the other widths 8, all radii 10) shows outer top corners clearly taller than wide (14 × 35) and square inner top corners.
- WPF draws with that geometry when the radii differ, the radius is not 0 and the widths differ, or the brush is translucent and the widths differ. Otherwise it strokes the outline with a pen centred half a width in, or one line per side, and fills the background with `DrawRoundedRectangle`. **Assumed**: both give the same shape. **Verified** that a radius too large for the box is cut to half the side per axis: a 240 × 60 rectangle with all radii 60 has ends 60 wide and 30 tall, not a pill (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/01 Rectangle and Ellipse.jpg). Consistent with `Revision Endurance.djson.png`: `DRS bg` (46 × 46, all radii 46) is a circle.
- **Assumed**: a negative width or radius draws no border, respectively rounds no corner. WPF's `Border` rejects negative `BorderThickness` and `CornerRadius` (validation callbacks in `Border.cs`, verified), so the binding leaves the default; not seen in SimHub. The corpus has none.
- **Verified** (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/00 Shared properties.jpg) and (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/01 Rectangle and Ellipse.jpg): `BackgroundColor` and `BorderColor` are drawn as solid colours, alpha included (`#80D43131` over a white bar). They go through SimHub's `BrushConverterEx` and `BrushConverter` (in `WoteverCommon`, not decompiled).

## TextItem layout

Sources:
- **Decompile**: the same `SimHub.Plugins.dll` and tools as "Background and BorderStyle" (classes `…Models.TextItem`, `…Models.SubProperties.Shared.BorderSize.PaddingStyle` and `…EditorControls.TextBlockWShadow`; the `defaultText` template in `controlstemplates.baml`).
- **WPF**: https://github.com/dotnet/wpf, `main` in December 2026: `TextBlock.cs` (`MeasureOverride`, `OnRender`), `FrameworkElement.cs` (`ComputeAlignmentOffset`, `GetLayoutClip`), `DirectWriteForwarder/CPP/DWriteWrapper/FontMetrics.h` and `FontFamily.cpp`.

Facts:
- **Verified** (decompile): without `UseMonospacedText`, a TextItem is drawn by the `defaultText` template: inside the `ControlHost` ("Background and BorderStyle"), a `Grid` of the item's `Width` × `Height` holds one `TextBlockWShadow`, a `TextBlock` that only adds a drop shadow. Its `Margin` is `TextPadding.Padding`, its `HorizontalAlignment`/`VerticalAlignment` are the item's, and `FontFamily` (through `DashFontConverter`, not decompiled), `FontSize`, `FontWeight`, `FontStyle`, `TextWrapping`, `Foreground` (`TextColor`) and `Text` are bound to the item's keys. `TextAlignment`, `TextTrimming` and `LineHeight` are not set, so they keep WPF's defaults: left, none, the font's own.
- **Verified** (decompile): `HorizontalAlignment`, `VerticalAlignment` and `TextWrapping` are WPF's enums: `Left`/`Top` 0, `Center` 1, `Right`/`Bottom` 2, `Stretch` 3; `WrapWithOverflow` 0, `NoWrap` 1, `Wrap` 2. `FontSize` is a `double`, the paddings `int`.
- **Verified** (decompile, `PaddingStyle.Padding`): the margin is `Thickness(max(PaddingLeft, 0), max(PaddingTop, 0), max(PaddingRight, 0), max(PaddingBottom, 0))`, so a negative padding counts as 0.
- **Verified** (WPF, `ComputeAlignmentOffset`): the text block (widest line × number of lines × line height) is placed in the box minus the padding at `(available − size) × 0`, `× 0.5` or `× 1` for alignment 0, 1 and 2, on each axis. The offset can be negative: a block larger than the area sticks out on both sides when centred, and on the left or top when aligned right or bottom.
- **Verified** (WPF, `TextBlock`): inside the block, lines keep the `TextBlock`'s `TextAlignment` (left), so the lines of a centred block are left-aligned with each other. Trailing spaces do not count in a line's width.
- **Assumed** (WPF source, `TextBlock.MeasureOverride` and `OnRender`, and the decompile: no `TextTrimming` or `LineHeight` in the template or in any implicit `TextBlock` style of `controlstemplates.baml`/`generic.baml`; not yet seen in SimHub output, see "Seen in SimHub"): with `TextTrimming` none, every line is measured and drawn, also those below the area, then clipped. **Verified** (WPF, `GetLayoutClip`): a block larger than the area is clipped to the area (the box minus the padding); a block that fits is not clipped, so ink outside its line boxes still shows. The `ControlHost` clips again to the box minus the border widths.
- **Verified** (WPF, `FontMetrics.h`): a line is `(ascent + descent + lineGap) / unitsPerEm × FontSize` tall, and its baseline is `(ascent + lineGap / 2) / unitsPerEm × FontSize` below its top. **Verified** (WPF, `FontFamily.cpp`): these are the metrics of the family's face that best matches Normal weight, style and stretch, used for every face of the family.
- **Assumed**: ascent, descent and line gap are DirectWrite's (WPF gets them from DirectWrite, which is not open source): the OS/2 `sTypoAscender`, `−sTypoDescender` and `sTypoLineGap` when `fsSelection` bit 7 (`USE_TYPO_METRICS`) is set; otherwise `usWinAscent`, `usWinDescent` and `max(0, hhea ascender − hhea descender + hhea lineGap − usWinAscent − usWinDescent)`, the "external leading" of the OpenType specification (OS/2, `usWinAscent`).
- **Assumed** (WPF's `Wrap`): lines break after spaces; a word wider than the line is broken between characters with `Wrap` and overflows with `WrapWithOverflow`. `\r\n` starts a new line (**verified**, "Seen in SimHub"); so do `\r` and `\n` alone.

How the editor differs (known; not SimHub facts):
- WPF breaks lines by the Unicode line-breaking rules (after hyphens too, around CJK characters); the editor breaks only after spaces, or between characters for a word that does not fit.
- Glyph shapes, kerning and advance widths come from the browser's text shaping, not DirectWrite's, so widths can differ by a fraction of a pixel per glyph.
- The face whose line metrics a family uses is picked by an approximation of DirectWrite's `GetFirstMatchingFont(Normal, Normal, Normal)`: upright before italic or oblique, then the weight nearest to 400 (a variable font's `wght` range counts as 0 when it holds 400), ties going to the first face by file path. DirectWrite also weighs stretch and, for Normal, prefers 500 over lighter weights, then lighter weights before heavier ones (e.g. it picks 500 out of 300 and 500, where the editor ties and takes the first by path). No corpus family has faces where these differ.
- A font that is not one of the dashboard's loaded fonts is drawn in the browser's `sans-serif` (`package.md`, "Fonts"), with that font's ascent + descent as the line height and no line gap.
- `UseMonospacedText` cells, the text shadow (`ShadowDepth`, `ShadowBlur`, `ShadowColor`, `ShadowDirection`) and `TextMask` are not drawn yet; cells and shadow are reported as warnings.

## Seen in SimHub: feature-test screenshots
Each case's settings are in `fixtures/feature-test/feature-test.djson`, its screen in the file name. The images are about 0.63 px per base px and JPEG-compressed, so positions are good to about ±2 base px; positions below are relative to the item's box.

Shared
- **Verified**: an opaque item with `Opacity` 50 is blended at 50 % (RectangleItem, ImageItem); `Opacity` 0 and `Visible` false draw nothing. Blending is on sRGB values: `#FFD43131` at 50 % over white gives 234,153,152. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/00 Shared properties.jpg) (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/05 Images.jpg)
- **Verified**: `Rotation` is applied to RectangleItem (30, 90, border band included), TextItem (−45, text and background turn together), ImageItem (90, 180) and GradientItem (45, the gradient turns with the box). (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/00 Shared properties.jpg) (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/05 Images.jpg) (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/11 GradientItem.jpg)
- **Verified**: `BackgroundColor` fills the whole box behind the content: behind an EllipseItem's ellipse, behind a TextItem's text, and behind and through a transparent image (`ring.png`), which is not tinted. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/00 Shared properties.jpg) (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/02 Text alignment and padding.jpg) (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/05 Images.jpg)
- **Verified**: `BorderStyle` is drawn on RectangleItem, TextItem, EllipseItem (a rectangular band around the box), GroupItem and LinearGaugeItem; widths T2 R6 B10 L14 measure as written, inside the box. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/00 Shared properties.jpg) (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/01 Rectangle and Ellipse.jpg) (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/02 Text alignment and padding.jpg) (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/08 GroupItem.jpg) (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/12 Linear gauge.jpg)

RectangleItem, EllipseItem
- **Verified**: a 240 × 60 rectangle with radii 30 is a pill. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/01 Rectangle and Ellipse.jpg)
- **Verified**: a RectangleItem draws nothing but the background and border of its box: an opaque fill, a half-alpha fill, and a transparent fill with a border show no other mark. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/01 Rectangle and Ellipse.jpg) Consistent with the corpus: no RectangleItem has a key outside this list: `$type`, `Name`, `Left`, `Top`, `Width`, `Height`, `Visible`, `BackgroundColor`, `BorderStyle`, `Bindings` (on 20 of them), `BlinkEnabled`, `BlinkDelay`, `BlinkPhasisInverted`, `IsFreezed`, `RenderingSkip`, `MinimumRefreshIntervalMS` and `IsRectangleItem`. Counted over the `.djson` files of the corpus folders (`_Backups` excluded): 100; with `Idle Screen.simhubdash`, the scope of "Defaults of omitted keys": 101; with `Revision Endurance.simhubdash` too: 117.
- **Verified** (decompile, `…Models.RectangleItem`, read from the IL with `dnfile`/`dncil`): the class declares only `IsRectangleItem`, `ComponentTypeName` and `SetDesignerDefaults`, and no property that draws anything. `IsRectangleItem` returns the constant `true`, so the key every file writes is a type marker, not a setting. `SetDesignerDefaults` sets the four `BorderStyle` widths to 2, then calls the base method. **Assumed**: that the RectangleItem template in `controlstemplates.baml` is an empty `ControlHost`, so the box is all there is. It was not decompiled here; the review of #48 reports it from a BAML decompile.
- **Verified**: the `EllipseThickness` stroke lies inside the box: thickness 12 on a 120 × 120 box has an outer diameter of 120. Thickness 0 draws no stroke; a `#00…` `FillColor` draws the stroke only. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/01 Rectangle and Ellipse.jpg)

TextItem
- **Verified**: `VerticalAlignment` places the line box (the font's line height), not the ink: with 2, the descender of `g` touches the box bottom. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/02 Text alignment and padding.jpg)
- **Verified**: `TextPadding` shrinks the area the text is aligned in by each side's value: L30 with H 0, R30 with H 2, T30 with V 0, B30 with V 2, and T10 R20 B30 L40 centred in the remaining 220 × 60. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/02 Text alignment and padding.jpg)
- **Verified**: text is clipped to the box: size 32 in an 80 × 24 box with V 1 is cut at top and bottom; a long line without `TextWrapping` is cut at the right edge. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/02 Text alignment and padding.jpg) (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/03 Text fonts and wrapping.jpg)
- **Verified**: with `TextWrapping` 2, a 200 × 60 box shows 2 of the 3 lines, with no partial line. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/03 Text fonts and wrapping.jpg) This does not show that lines below the box are dropped: the text is in the fallback sans, whose lines are about 30 px apart in the screenshots of the wrapped cases (Segoe UI's 1.33 em gives 29.3 px at size 22), which puts the third line's top 1.5 px above the box bottom, where it has no ink. **Assumed** from WPF source and the decompile, not yet seen in SimHub output ("TextItem layout"): every line is drawn, then clipped, so in Turret Road (1.093 em, 24 px lines) the third line would show, cut.
- **Verified**: with `HorizontalAlignment` 1, a multi-line text (wrapped, or split by `\r\n`) is centred as a block and its lines are left-aligned with each other, not centred one by one. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/03 Text fonts and wrapping.jpg)
- **Verified**: `\r\n` in `Text` starts a new line; a `TextColor` of `#80FFFFFF` is drawn at half alpha. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/03 Text fonts and wrapping.jpg)
- **Verified**: `FontWeight` `Bold` and `FontStyle` `Italic` are applied to `Arial` (bold, italic, bold italic). (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/03 Text fonts and wrapping.jpg)
- **Verified**, cause unknown: in these screenshots every `"Font": "Turret Road"` item is drawn in a default sans (looks like Segoe UI), not in the bundled `_SHFonts/TurretRoad-*.ttf` (family `Turret Road`); `Arial` items are Arial. So they show nothing about Turret Road's weights, metrics or wrap points, nor about synthesised bold or italic (the fallback and Arial have real faces). (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/03 Text fonts and wrapping.jpg)
- **Verified**: with `UseMonospacedText`, each character takes a cell of `CharWidth`, and each character of `SpecialChars` one of `SpecialCharsWidth`; a space takes a `CharWidth` cell. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/04 Monospaced text.jpg)
- **Verified**: each glyph is drawn at its own size, centred in its cell; with `CharWidth` 16 at size 40 neighbouring glyphs overlap. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/04 Monospaced text.jpg)
- **Verified**: the row of cells is aligned as a whole by `HorizontalAlignment` (0 at the left, 1 centred, 2 ending at the right edge) and moved by `TextPadding`. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/04 Monospaced text.jpg)
- **Verified**: `SpecialChars: "."` replaces the default set: `:` then takes a `CharWidth` cell. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/04 Monospaced text.jpg)

ImageItem
- **Verified**: with `AutoSize` false the image is stretched to the box, aspect ratio not kept (240 × 60, 60 × 120). (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/05 Images.jpg)
- **Verified**: with `AutoSize` true the item is the image's size × `AutoSizeScale` at its `Left`/`Top`, whatever `Width`/`Height` say: written 120 × 120 draws 64 × 32, and its `BackgroundColor` covers only that; scale 2.5 draws 160 × 80. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/05 Images.jpg)

Layer
- **Verified**: `Group: false` makes no visible difference to a layer with one child. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/06 Layers.jpg)
- **Verified**: `Repetitions` 0 draws one copy. Offsets add up per copy: `RepeatTopOffset` 50 + `RepeatLeftOffset` 50 gives a diagonal, and a repeated layer (3 extra, `RepeatLeftOffset` 70) inside one repeated twice (`RepeatTopOffset` 50) gives a 3 × 4 grid. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/07 Layer repetitions.jpg)

GroupItem
- **Verified**: children are clipped to the group's box: a child at 100,50 (120 × 80) in a 160 × 100 group is cut at the group's right and bottom edges. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/08 GroupItem.jpg)
- **Verified**: a GroupItem in a GroupItem is placed relative to the outer group, and its children relative to it; a GroupItem in a Layer is placed at its own `Left`/`Top`. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/08 GroupItem.jpg)
- **Verified**: a group's `Opacity` fades it as a whole: with `Opacity` 50, where the second child overlaps the first only the second shows, at 50 % (17,48,112). (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/08 GroupItem.jpg)
- **Verified**: with `BorderStyle` (width 4, radii 16), a child at 0,0 is clipped to the rounded corner, the band is drawn over it, and the child is not moved by the border. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/08 GroupItem.jpg)

GradientItem
- **Verified**: `StartPoint`/`EndPoint` are relative to the box (horizontal, vertical, 0,0 to 1,1 diagonal); three stops at 0, 0.25, 1 are placed at those offsets. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/11 GradientItem.jpg)
- **Verified**: before `StartPoint` 0.6 the first stop's colour is drawn solid (`Pad`); the brush's `@Opacity` 0.5 blends the whole gradient at 50 %; a stop of `#00D43131` fades to see-through. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/11 GradientItem.jpg)

LinearGaugeItem
- **Verified**: the fill covers (`Value` − `Minimum`) / (`Maximum` − `Minimum`) of the box's length: 70 of 0..100 is 70 %, 100 of 50..150 is 50 %, −25 of 0..−100 is 25 % from the start (an inverted range still fills from the start). (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/12 Linear gauge.jpg)
- **Verified**: `Value` 0 and −20 of 0..100 draw no fill, 150 draws a full bar and nothing outside the box (clamping and clipping give the same pixels). (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/12 Linear gauge.jpg)
- **Verified**: horizontal `GaugeAlignment` 0 fills from the left, 1 is centred, 2 fills from the right; vertical 0 fills from the bottom, 1 is centred, 2 fills from the top. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/12 Linear gauge.jpg)
- **Verified**: `Steps` rounds the fill to whole steps: 72 with 10 steps → 70 %, 75 with 10 → 80 %, 50 with 5 → 40 %. This rules out rounding down (75 → 70) and rounding half up (50 → 60). **Assumed**: .NET `Math.Round` (half to even), which fits all three. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/12 Linear gauge.jpg)
- **Verified**: `UseAlternateStyle` true draws the fill in `AlternateGaugeColor` instead of `GaugeColor`. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/12 Linear gauge.jpg)
- **Verified**: `BackgroundColor` fills the whole box; a `#80FFCB31` `GaugeColor` is blended over it (157,132,52 over `#3A3A3A`). (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/12 Linear gauge.jpg)

WidgetItem
- **Verified**: `InitialScreenIndex` picks the widget's screen (0 blue, 1 orange). (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/13 Widget.jpg)
- **Verified**: the widget is never scaled to the box. With `AutoSize` true and a 360 × 180 box, the 240 × 120 widget is drawn at its own size at `Left`/`Top`. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/13 Widget.jpg)
- **Verified**: with `AutoSize` false and a 360 × 90 box, the widget is drawn at its own size, centred across (60 px in), top-aligned, and cut off at the box bottom. **Assumed** for other box sizes; this is the only case. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/13 Widget.jpg)
- **Verified**: a widget's `Opacity` fades it as a whole: its yellow corner marker over its own blue frame shows as 50 % yellow over black (125,102,26), with no blue mixed in. (owner SimHub screenshot, fixtures/feature-test/simhub-screenshots/13 Widget.jpg)

## Things SimHub can't do (editor should not offer them)
Vector paths, boolean ops, gradients on shapes (except GradientItem), drop shadows/blur, letter-spacing, image tinting, text on path, auto-layout (except GroupItem stacking), per-run text styling.
