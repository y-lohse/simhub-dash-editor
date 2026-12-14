# SimHub DashStudio item model — editor scope reference

**Status of these facts:** everything below is **assumed** — taken from the sources listed, not yet verified by this project. OpenDash's notes are themselves verified against decompiled SimHub 9.12.6 and a test VM, so they are the strongest source. When this project verifies or contradicts a fact, mark it inline as **verified** (with how) or correct it.

Sources (Dec 2026):
- OpenDash `docs/research/simhub-dash-format.md` + `packages/generator/src/model.ts` (MIT, verified against decompiled SimHub 9.12.6 and a Windows test VM) — https://github.com/xorob0/OpenDash
- SimHub wiki, Dash Studio Bindings — https://github.com/SHWotever/SimHub/wiki/Dash-Studio---Bindings
- OESimRacing toolbox transcription (SimHub 9.11.22) — https://oesimracing.com/simhub/custom-dash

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
| Rotation | double | ✅ | degrees clockwise about centre (decompiled; centre **verified**, see "Drawing" below) |
| Visible | bool | ✅ | |
| Opacity | double | ✅ | 0–100 |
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
- **Assumed**: `TextItem.TextWrapping` is the WPF `TextWrapping` enum written as a number (`WrapWithOverflow` 0, `NoWrap` 1, `Wrap` 2). The corpus only has `2`, on three items of `Porsche 992 GT3 Cup/Porsche 992 GT3 Cup.djson`; OpenDash's serialiser writes the names (`"Wrap"`/`"NoWrap"`) instead, which Json.NET also reads for an enum.
- **Assumed** (OpenDash notes, a SimHub 9.9.5 `TextItem` quoted in full): `FontStyle` is written as a WPF style name, `"Italic"`. No corpus item has `FontStyle`. `FontWeight` takes WPF weight names; the corpus has `"Thin"`, `"Medium"` and `"Bold"`.
- **Assumed** (OpenDash `serialize.ts`): `TextPadding` is an object with `PaddingTop`, `PaddingBottom`, `PaddingLeft`, `PaddingRight`. No corpus item has `TextPadding`.
- **Assumed** (OpenDash `serialize.ts`): a repeating `Layer` writes `Repetitions` (in OpenDash's model, the number of extra copies), `RepeatTopOffset`, `RepeatLeftOffset` and `PrepareRepetitions: true`; what `PrepareRepetitions` does is not recorded. Every corpus layer has `Repetitions: 0` and none of the other keys.
- **Verified** (corpus, 10 `GroupItem`s): `ChildsPositioning`, `ChildsPositioningAlignment`, `ChildAlignmentHorizontal` and `ChildAlignmentVertical` are `0` in every sample, and `GroupPadding`/`ChildsMargin` are `{}`; no other value has been seen in SimHub output.
- **Assumed** (decompile, see below; Json.NET writes an enum as its number, as the corpus shows): the `GroupItem` layout enums are
  - `ChildsPositioning` (enum `ChildsPositioning`): `Absolute` 0, `Vertical` 1, `Horizontal` 2, `Stretch` 3;
  - `ChildsPositioningAlignment` (enum `ChildsAlignment`): `LeftOrTop` 0, `Center` 1, `RightOrBottom` 2;
  - `ChildAlignmentHorizontal` (enum `ChildHorizontalAlignment`): `Absolute` 0, `Left` 1, `Center` 2, `Right` 3, `Stretch` 4;
  - `ChildAlignmentVertical` (enum `ChildVerticalAlignment`): `Absolute` 0, `Top` 1, `Center` 2, `Bottom` 3, `Stretch` 4;
  - `GroupPadding` is a `PaddingStyle` (`PaddingTop`, `PaddingBottom`, `PaddingLeft`, `PaddingRight`, int) and `ChildsMargin` a `MarginStyle` (`MarginTop`, `MarginBottom`, `MarginLeft`, `MarginRight`, int).
- **Assumed** (decompile, `GroupItem.UpdateChildPositions` and the methods it calls): a layout is computed by the model, which overwrites the children's `Left`/`Top` (and `Width`/`Height` when stretching); it runs when the group gets its dashboard (`OnOwnerChanged`) and when the group or a child moves. With `ChildsPositioning` 0 nothing is changed. Otherwise only visible children that are not `Layer`s are placed, in file order. With `W`/`H` the group's size, `P` = `GroupPadding`, `M` = `ChildsMargin`:
  - Vertical (1): children are stacked top to bottom, each taking `M.Top + Height + M.Bottom`. The stack starts at `P.Top` (alignment 0), `(H − stack) / 2` (1) or `H − stack − P.Bottom − M.Bottom` (2; `M.Bottom` is subtracted twice). Each child's `Top` is its slot start + `M.Top`. `ChildAlignmentHorizontal` sets `Left`: 0 keeps it, 1 `M.Left + P.Left`, 2 `W/2 − Width/2`, 3 `W − Width − M.Right − P.Right`, 4 `Left = M.Left + P.Left` and `Width = W − P.Left − P.Right − M.Left − M.Right`.
  - Horizontal (2): the same across, with `Left`/`Width`, `P.Left`/`P.Right` and `M.Left`/`M.Right`; the start for alignment 2 is `W − stack − P.Right` (no extra margin). `ChildAlignmentVertical` sets `Top` the same way as above (0 keeps it, 1 top, 2 centre, 3 bottom, 4 stretch).
  - Stretch (3): every child gets `Width = W − P.Left − P.Right − M.Left − M.Right`, `Height = H − P.Top − P.Bottom − M.Top − M.Bottom`, `Top = P.Top + M.Top` and `Left = P.Left + M.Bottom` (the code adds `MarginBottom`, not `MarginLeft`).
  - Centring a child (`ChildAlignmentHorizontal`/`ChildAlignmentVertical` 2: `W/2 − Width/2`, `H/2 − Height/2`) ignores both `GroupPadding` and `ChildsMargin`. Centring the stack (`ChildsPositioningAlignment` 1) ignores only `GroupPadding`: the margins still count in the stack size and in each child's offset. `ChildAlignmentHorizontal` only applies to vertical stacking and `ChildAlignmentVertical` only to horizontal stacking (Dash Studio greys out the other one).
- **Assumed** (OpenDash `model.ts`/`serialize.ts`): `TextItem` `HorizontalAlignment`/`VerticalAlignment` are numbers 0/1/2 = left-top/centre/right-bottom; `LinearGaugeItem` `GaugeOrientation` 0 horizontal / 1 vertical. **Assumed** (decompile): `GaugeAlignment` is `LeftOrBottom` 0, `Center` 1, `RightOrTop` 2, so on a vertical gauge 0 is the bottom. The corpus confirms the alignments are numbers 0–2, not their meaning.
- "Decompile" in this section means SimHub 9.12.6's `SimHub.Plugins.dll` as committed in OpenDash (`plugin/lib/SimHub.Plugins.dll`, commit `69d5b55`, sha256 `272b163bbb1821b36516d95a77f43ee4b62576df2fc2e6ae0d24b7158b275b12`), decompiled to C# with `ilspycmd -p` (types `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GroupItem`, `ContainerItemBase`, the enums above and `…Models.SubProperties.Shared.BorderSize.PaddingStyle`/`MarginStyle`). None of it has been seen in SimHub's output yet; the `GroupItem stacking` and `GroupItem child alignment` screens of `fixtures/feature-test/` are there to check it.

### Defaults of omitted keys
Only these are in `src/model/defaults.ts`; any other omitted key has an unknown default.

| Key | Default | Status and source |
|---|---|---|
| `Opacity` | 100 | **assumed** — OpenDash notes: decompiled `ShouldSerialize*` (SimHub 9.12.6) |
| `BlinkDelay` | 250 | **assumed** — same |
| `TextItem.CharWidth` | 40 | **assumed** — same |
| `TextItem.SpecialCharsWidth` | 20 | **assumed** — same |
| `TextItem.FontWeight`, `TextItem.FontStyle` | `Normal` | **assumed** — WPF's default for both; the corpus writes `FontWeight` only as `Thin`, `Medium` or `Bold`, never `Normal`, and never writes `FontStyle` |
| `Rotation` | 0 | **assumed** — OpenDash `serialize.ts`: `DefaultValueHandling.IgnoreAndPopulate`, omitted when 0 |
| `BlinkEnabled`, `BlinkPhasisInverted` | false | **assumed** — OpenDash writes them only when true; corpus writes `BlinkEnabled` only as `true` |
| `Layer.Repetitions`, `Layer.RepeatLeftOffset` | 0 | **assumed** — OpenDash writes them only when repeating / non-zero |
| `Layer.RepeatTopOffset` | 30 | **assumed** — OpenDash `serialize.ts`: "SimHub's own default is 30" |
| `ImageItem.AutoSizeScale` | 1 | **assumed** — OpenDash `serialize.ts`: "SimHub's own default" |
| `BorderStyle` widths and radii | 0 | **verified** — decompile (see "Background and BorderStyle"): `int` fields without initialiser |
| `BorderStyle.BorderColor` | `#FFFFFFFF` | **verified** — decompile: initialised to `Colors.White`, and `ShouldSerializeBorderColor` omits it when white |
| `BackgroundColor` (drawable items) | `#00FFFFFF` | **verified** — decompile: `DrawableItem.BackgroundColor` initialised to `Colors.Transparent` |

Not included because the sources disagree: `TextItem.SpecialChars` — OpenDash's notes say `.,:`, its serialiser says SimHub 9.12.6's default is `.,:;`.

Not included because no source records it: `Visible`. Every one of the 1,290 items in the corpus (the `.djson` files of every corpus folder, `_Backups` excluded, and of `Idle Screen.simhubdash`) writes it, and OpenDash's serialiser always writes it too, so its default never shows.

## Drawing
"Thumbnail" below means `Revision Endurance.djson.png` (400 × 300, written by SimHub for the 1024 × 768 `Main` screen) in the corpus.

- **Verified** (thumbnail): items are drawn in file order, so a later item is drawn over an earlier one. In the `Gear` GroupItem, the `gear` text (`N`, child 1) shows over the opaque `bg` rectangle (`#FFD9D9D9`, child 0). In the `stints view` Layer, the `stint` GradientItem (child 1) shows over the opaque `timeline bg` rectangle (`#FF1D1D1D`, child 0), and in the `DRS` Layer the `DRS` image (child 1) shows over `DRS bg` (child 0). This covers `Layer` and `GroupItem` children. **Assumed** for a screen's top-level `Items`: none of the corpus thumbnails shows two overlapping top-level items clearly. `UC-10`'s `Matrix 1` preview (`Haltech UC-10.djson.03.png`, 267 × 100) is consistent with it: its `LinearGaugeItem` (item 1) appears to be drawn over the opaque `GREY` rectangle (item 0), but the preview is too small to be sure.
- **Verified** (thumbnail and `Revision Endurance.djson.ressources`): `Rotation` turns an item about its centre. Two images are not symmetric top to bottom, and the thumbnail shows both upside down, so the rotation is applied:
  - `rear aero` (ImageItem, box 782, 462, 156 × 36, `Rotation` 180) draws `spoiler.png`, whose two posts hang below the wing. In the thumbnail the posts stand above the wing.
  - `spoiler` (ImageItem, box 740, 131, 240 × 35, `Rotation` 180) draws `bumper.png`, a U whose ends rise at the top and whose slots are near the bottom. In the thumbnail the ends hang down and the slots are near the top.

  Both are drawn inside their own boxes (`rear aero` below the engine). Turned about the top-left corner, `rear aero` would cover 626–782 × 426–462, where the thumbnail shows only the timing table. The direction (clockwise for positive angles) is **assumed** from OpenDash's decompile notes: the corpus only rotates by 180° or ±90° on images that look the same either way.
- **Verified** (thumbnail): a `GroupItem` child's `Left`/`Top` are relative to the group (with `ChildsPositioning` 0), unlike a `Layer` child's. The `Gear` GroupItem is at 522, 1; its `bg` child (`#FFD9D9D9`, the only item of that colour) is at 0, 0, 153 × 242. The thumbnail is `#D9D9D9` at base 530, 200 and 660, 230, which lie inside the group's box and outside the box `bg` would have at 0, 0 on the screen.
- **Layers.** "Decompile" here means SimHub 9.12.6's `SimHub.Plugins.dll`, as committed in OpenDash (`plugin/lib/SimHub.Plugins.dll`, commit `69d5b55`, sha256 `272b163b…`), read by this project with `dnfile`/`dncil` (IL and custom attributes) and `strings` (the BAML resources `outputplugins/graphicaldash/render/controlstemplates.baml` and `themes/generic.baml`, whose structure is inferred from the order of their strings). None of it is seen in SimHub's output: no corpus layer (every `.djson` of every corpus folder and `.simhubdash`, `_Backups` excluded) has `Opacity`, `Rotation` or `BlinkEnabled`, and every one has `Repetitions` `0`.
  - **Assumed** (decompile): a layer adds no box and no offset; its children are drawn at their own coordinates. A `Layer` is drawn by a `LayerPresenter`, whose template places each child on an `Owner.BaseWidth` × `Owner.BaseHeight` canvas at the child's `CanvasLeft`/`CanvasTop`, and `Layer.CanvasLeft`/`CanvasTop` return 0.
  - **Assumed** (decompile): a hidden layer hides all its children. Each item in a presenter, a nested `Layer` included, binds its visibility to its own `VisibleEx`, and a collapsed WPF element hides its subtree. What collapses a top-level layer was not traced. `Layer` overrides `VisibleEx` as `Repeated + 1 > 0 ? base.VisibleEx : false`, where `Repeated` is the property behind the JSON key `Repetitions` (extra copies), so a layer whose `Repetitions` is −1 or less is hidden too.
  - **Assumed** (decompile): a layer's `Rotation` is ignored; its children still turn by their own. `Rotation` is applied only by `ControlHost` (a `RotateTransform` bound to `DataContext.Rotation`), and a layer is drawn by a `LayerPresenter`, not a `ControlHost`. `Layer` overrides `Rotation` with `[Browsable(false)]`, which hides it from SimHub's property panel, as it does `Left`, `Top`, `Width`, `Height` and `BackgroundColor`. The Layer template in `controlstemplates.baml` does bind a `RenderTransform`, but that is `DrawableItem.RenderTransform`: a `SkewTransform` from `SkewAngleX`/`SkewAngleY`, null when both are 0, and `Layer` returns 0 for both, so it never turns or skews a layer.
  - **Assumed** (decompile): a layer's `Opacity` fades the layer as a whole and multiplies with its children's own. The layer's template binds the presenter's `Opacity` to `OpacityEx`; `Layer` does not override `Opacity`. WPF applies a container's `Opacity` to its children composited together, so overlapping children do not show through each other.
- **Assumed**: `Opacity` outside 0–100 is clamped, as WPF clamps `UIElement.Opacity` to 0–1. The corpus has two `Opacity` values, both inside the range: 50 (`Porsche 992 GT3 Cup/CommonItems.djson`, `FAKE_ICONS`) and 25 (`Idle Screen.simhubdash`).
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
- WPF draws with that geometry when the radii differ, the radius is not 0 and the widths differ, or the brush is translucent and the widths differ. Otherwise it strokes the outline with a pen centred half a width in, or one line per side, and fills the background with `DrawRoundedRectangle`. **Assumed**: both give the same shape, including a radius too large for the box being cut to half the side. Consistent with `Revision Endurance.djson.png`: `DRS bg` (46 × 46, all radii 46) is a circle.
- **Assumed**: a negative width or radius draws no border, respectively rounds no corner. WPF's `Border` rejects negative `BorderThickness` and `CornerRadius` (validation callbacks in `Border.cs`, verified), so the binding leaves the default; not seen in SimHub. The corpus has none.
- **Assumed**: `BackgroundColor` and `BorderColor` become solid brushes of that colour. They go through SimHub's `BrushConverterEx` and `BrushConverter` (in `WoteverCommon`, not decompiled).

## Things SimHub can't do (editor should not offer them)
Vector paths, boolean ops, gradients on shapes (except GradientItem), drop shadows/blur, letter-spacing, image tinting, text on path, auto-layout (except GroupItem stacking), per-run text styling.
