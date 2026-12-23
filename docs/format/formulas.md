# Formulas

## Language

The syntax below is **assumed** for SimHub, based on the [NCalc v1.3.8 grammar][grammar] and the pinned SimHub wiki page [NCalc scripting — Language basics][wiki]. Where their descriptions differ, the grammar governs the editor's syntax. OpenDash's [parser][opendash] covers only the subset its generator writes; it is not the language specification.

| Feature | Accepted syntax and source | What the wiki omits or describes differently |
| --- | --- | --- |
| Numbers | **Assumed** ([grammar, lines 207–209][values], [248–255 and 268–279][numbers]): ASCII digits for integers; a dot followed by at least one digit (the leading digits may be omitted), or an exponent, for floating point. Exponents use `e` or `E`, an optional `+` or `-`, and digits. A leading minus is unary, not part of the literal. | The grammar reads floating-point literals as Double, even without an exponent; the wiki calls non-exponent forms Decimal. It also omits the grammar's Int64 fallback when an integer does not fit Int32. A trailing bare dot, as in `2.`, is not a float. |
| Dates and booleans | **Assumed** ([grammar, lines 211–214][values], [236–242][identifiers], [261–263][delimited]; [wiki][wiki]): `#…#` delimits date text, whose interpretation is culture-dependent; `true` and `false` are booleans. Keywords (`true`, `false`, `and`, `or`, `not`) are **assumed** case-insensitive, as described by [OpenDash's parser notes][opendash]; the upstream grammar itself spells them lowercase. | Date text is kept as written, without conversion or validation by this parser. `null` is an identifier, not a literal in the grammar. |
| Strings | **Assumed** ([grammar, lines 21–53][decode], [257–259][delimited], [281–299][escapes]): single quotes surround text. The escapes are `\\`, `\'`, `\n`, `\r`, `\t` and `\u` followed by exactly four hexadecimal digits. Raw U+0000–U+001F are not allowed. Each Unicode escape is decoded separately (a surrogate escape decodes to the replacement character). | Unicode escapes and the raw control-character restriction. |
| Parameters | **Assumed** ([grammar, lines 216–219][identifiers], [244–246][identifiers], [265–279][delimited]; [wiki][wiki]): bare identifiers start with an ASCII letter or `_`, followed by letters, `_` or digits; bracketed names can hold anything up to the first `]`, including dots, spaces, and an empty name. Bracketed names keep their spelling and are never keywords. | The exact bare-name alphabet and bracket rules (no escaping `]`). A contiguous `e+` or `e-` starts an exponent token rather than an identifier and operator ([generated lexer, `DFA14`][lexer]); use `e + 2` or `[e]+2` for a parameter. |
| Calls and grouping | **Assumed** ([grammar, lines 201–205 and 216–234][primary]; [wiki][wiki]): either identifier form can be a function name followed by parentheses containing zero or more comma-separated expressions. Parentheses also group expressions. Function name spelling is retained; function matching is **assumed** case-insensitive ([OpenDash's parser notes][opendash]). | Bracketed function names and full expressions (including conditionals) as arguments. |
| Whitespace | **Assumed** ([grammar, lines 301–303][whitespace]): spaces, tabs, LF, CR and form feeds are ignored between tokens. | The editor also ignores other Unicode whitespace between tokens; this is editor input policy, not a SimHub claim. |

**Assumed** precedence and associativity, from [grammar lines 77–205][operators] (loosest to tightest):

| Operators | Association |
| --- | --- |
| `? :` | One conditional at this level. Use parentheses around a nested conditional, e.g. `a ? b : (c ? d : f)`. |
| `or`, `\|\|` | Right |
| `and`, `&&` | Left |
| `\|` | Right |
| `^` | Left |
| `&` | Left |
| `=`, `==`, `!=`, `<>` | Left |
| `<`, `<=`, `>`, `>=` | Left |
| `<<`, `>>` | Left |
| `+`, `-` | Left |
| `*`, `/`, `%` | Left |
| `!`, `not`, `-`, `~` | Unary, applied to a primary. Use `!(!a)`, not `!!a`. |
| Values, parameters, calls, parentheses | Primary |

The wiki lists many of the same operators but does not show the ternary, the full bitwise/equality/relational precedence, or the right associativity of `or` and `|`. Its reference to “power” is not a separate operator in the grammar (`^` is bitwise XOR).

The parser returns syntax only: integer and decimal nodes preserve the original token text, and each node carries a zero-based UTF-16 position. Grouping changes the tree shape without adding a node. Alias operators have a single representation in the tree. Errors are returned as a message and offset; unclosed delimiters point to the opener, and unexpected tokens or characters point to where they start.

## Values and operators

All SimHub behavior in the following sections is **assumed**, not verified in SimHub.

| Behavior | Assumption and source |
| --- | --- |
| Literal kinds | **Assumed** ([NCalc grammar, lines 207–214 and 248–255][values], [numbers][numbers]; [OpenDash `values.ts`, lines 4–17][od-values]): integer text is read exactly as signed Int32, then Int64 if the positive literal overflows Int32, or fails if it exceeds Int64. The sign is a separate operator. Point and exponent literals are Double. Decimal is used for `abs` and decimal text converted in arithmetic. Single can arrive from an input, e.g. [iRacing steering angle][od-single]. Strings, booleans, DateTime, TimeSpan and null remain distinct. The editor keeps Int64 and ticks exactly, and represents Decimal as a signed coefficient of at most 96 bits with scale 0–28 ([.NET Decimal][net-decimal]). |
| Date literals | **Assumed** ([grammar, lines 211–212][values], [wiki: Dates and Times][wiki], [.NET DateTime.Parse][net-date]): the literal is read as DateTime. For the editor the culture is invariant: numeric dates use month/day/year unless they start with the year, and month/day names are English. Dates support a time, AM/PM, fractions through seven digits, and offsets. Two-digit years are in 1930–2029. Offset-bearing values are normalized to UTC, not the host machine's local zone. A date/time missing today's date or year requires a reference date supplied by the caller; the evaluator never reads the clock. This is a deterministic subset of `DateTime.Parse`, not a promise to accept every .NET spelling. |
| Arithmetic | **Assumed** ([NCalc `Numbers.cs`, lines 7–1057][ncalc-numbers]; [OpenDash `operators.ts`, lines 11–15, 77–135][od-operators]): `+ - * / %` promote Int32 → Int64 → Single → Double; Decimal combines with integer or Decimal, not Single/Double. Signed integer `+ - *` wrap at their width. Integer division truncates toward zero and remainder follows the dividend's sign. Numeric text is parsed as invariant Decimal before arithmetic; a leading string in `+` instead concatenates, treating null as empty and using invariant conversions on the right. Unary minus is Int32 `0` minus its operand. `/` follows the upstream [visitor, lines 121–125][ncalc-binary]: when neither operand is Double, Single or Decimal, the left one is converted to Double first, so `7 / 2` gives Double `3.5` and an integer divided by zero gives infinity (rejected as a final result, see Failures). **Verified**: the owner typed `7 / 2` in a Dash Studio binding and SimHub showed `3.5` (reported on [#103](https://github.com/y-lohse/simhub-dash-editor/pull/103)); OpenDash's integer-division model is wrong here. |
| Comparisons | **Assumed** ([visitor, lines 35–60, 127–163][ncalc-compare]; [OpenDash `operators.ts`, lines 6–10, 146–223][od-operators]): `= != < <= > >=` convert both operands to the first present type in Int64, Double, Boolean, String, Decimal order, otherwise to the left operand's type. For example, `2 > '10'` is lexical, `2.0 > '10'` is numeric, `2 = true` compares Booleans, and `8 = Single(7.5)` rounds the Single to Int32 whereas `Single(7.5) = 8` compares Singles. `Single(…)` here denotes an input value, not formula syntax. Same-kind TimeSpan and DateTime compare ticks; DateTime may convert to string, but TimeSpan does not implement `IConvertible` ([.NET Convert.ChangeType][net-convert]). String comparisons use the editor's `en-US` collation as an approximation of the invariant .NET comparer. |
| Logic and bitwise | **Assumed** ([visitor, lines 62–75, 111–119, 181–224][ncalc-binary], [.NET Convert][net-convert]): `and` stops on false, `or` on true, and `? :` picks only one branch. These and `!` use `Convert.ToBoolean`: null is false, numbers test nonzero, and text accepts true/false ignoring case. Bitwise `& \| ^ << >> ~` convert operands to UInt16 (numeric fractions round to even, null gives 0, out-of-range values fail), return Int32 and mask shift counts to five bits. |

## Failures

- **Assumed** ([OpenDash format notes, lines 1020–1032, 1056–1068][od-errors]): an unknown function, wrong argument count, or thrown formula can leave a SimHub text item empty. The editor returns `{ reason, position }` as an error instead. Positions come from the failing node, even when it is a lazy argument of another call. Known but unimplemented functions fail with `not supported yet: <name>`; that message is editor behavior, not a SimHub claim.
- **Assumed** ([NCalc `Numbers.cs`, lines 7–1057][ncalc-numbers], [visitor, lines 35–60][ncalc-compare], [OpenDash format notes, lines 1056–1068][od-errors]): null operands in arithmetic and comparison fail; unsupported type combinations, invalid conversions, and overflow in checked conversions or Decimal arithmetic fail. The editor treats unsupported DateTime/TimeSpan numeric operations as failures rather than accepting a null fallthrough from upstream `Numbers`. A null concatenated to a string, `Convert` of null, and the special null handling of `max`/`min` are not arithmetic or comparison failures.
- **Assumed** ([`Numbers.Divide` and `Numbers.Modulo`, lines 660–1057][ncalc-divide]; [OpenDash `operators.ts`, lines 114–133][od-operators]): integer remainder and Decimal division or remainder by zero fail (integer `/` is Double division, see Arithmetic); signed integer remainder overflow fails. Double/Single division and remainder follow IEEE rules. [OpenDash format notes, lines 489–499][od-bindings] report that applying a bound infinite Double (e.g. to `Width`) throws, not that every intermediate infinity throws. The editor rejects a **final** non-finite numeric result at its producing node, including NaN and Single as a conservative guess for unusable binding values; non-finite intermediates can still be consumed, e.g. `(1.0 / 0) > 2.0`. Literal overflow fails directly rather than yielding infinity as input ([.NET Double.Parse][net-double]).

## Inputs

- **Assumed** ([OpenDash format notes, lines 371–375][od-short]; [standard inputs](inputs.md)): short game-property names share the `DataCorePlugin.GameData.` namespace: `[Rpms]`, `Rpms`, and `[DataCorePlugin.GameData.Rpms]` all ask the caller for `DataCorePlugin.GameData.Rpms`. Qualified plugin names pass through; no extra `NewData` alias is inferred. The editor applies this rule to any nonempty unqualified name, including uncatalogued names.
- **Assumed** ([visitor, lines 629–665][ncalc-inputs]; [OpenDash `scope.ts`, lines 30–35 and 60–77][od-scope]): ordinary input names preserve case and compare case-sensitively. A missing input is null in the editor, matching OpenDash's account of an unpublished property rather than the bare upstream engine's undefined-parameter exception. `variable.` names use the same caller lookup with the entire key lowercased (see [OpenDash format notes, lines 294–301][od-variable]); the evaluator does not compute dashboard variables; the live computation answers those reads.

## Context

Everything a formula reads besides its own text comes in one `FormulaContext` (`src/formula/formula-context.ts`); the live computation (`src/live/`) builds it for each binding. This is editor API, not a SimHub claim.

| Field | What it holds | Who fills it in the live computation |
| --- | --- | --- |
| `lookup` | Input values by normalised name (see Inputs); `undefined` for a missing input | The test values' inputs; `variable.` names read the dashboard's variables (`docs/format/simhub-item-model.md`, "Dashboard variables") |
| `time` | `nowMs`, `random` and the evaluating binding's own `memory` (see Functions with memory over time) | The frame's time and random source; the memory is kept per binding location, or per dashboard variable, in the live state |
| `referenceDate` | Today, in DateTime ticks, for date literals without a date (see Date literals); absent without a wall clock | The `DataCorePlugin.CurrentDateTime` input, when it is a date |
| `dashboard` | Screen names, dashboard size and directory, repeat indices, RPM range and the `getvalue`/`setvalue` store (see Dashboard-info, indirect and hardware functions) | Screen and dashboard (see `docs/format/simhub-item-model.md`, "Bindings"); the store is kept in the live state |
| `hardwareValues` | Results of hardware and system calls, by `hardwareCallKey` | The test values' hardware values |
| `field` | The field of cars, in leaderboard row order | The test values' field of cars |

`dashboard.directory`, `dashboard.repeatIndices`, `dashboard.width`/`height` (a dashboard without `BaseWidth`/`BaseHeight`) and `dashboard.minimumShownRpm`/`maxRpm` (without the `CarSettings_MinimumShownRPM`/`CarSettings_MaxRPM` inputs) are optional because the live computation does not always have them; the functions reading them fail when they are absent.

## Functions

**Assumed** names and argument counts come from [OpenDash `ncalcFunctions.ts`, lines 61–185][od-functions], with families assigned by what calls read or compute. Function names match case-insensitively (lines 177–185 and 316–334); upstream NCalc requires `IgnoreCase` for this ([`Expression.cs`, lines 20–45][ncalc-expression], [`EvaluationOption.cs`, lines 8–28][ncalc-options], [visitor, lines 597–619][ncalc-case]). Dispatch validates arity before requesting any arguments. Arguments are evaluated only on request ([visitor, lines 233–260 and 554–593][ncalc-lazy], [membership and `if`][ncalc-if]). Exact names take precedence: `drivergamespecificdata` is not a `driver…` match, and `driversector…` is checked before `driver…`. `left` and `right` take `(value, startIndex, maxLength)`. `getbestlapopponentleaderboardposition` and its class-only variant need one dummy argument ([OpenDash format notes, lines 1045–1052][od-errors]).

**Assumed** built-in result types ([visitor, lines 263–593][ncalc-builtins], [OpenDash format notes, lines 1143–1155][od-max], [.NET Math.Round][net-round]): `abs` converts to Decimal and returns Decimal; `sign` returns Int32 and fails on NaN. `max`/`min` parse strings as Decimal first, return the other converted operand for a null on one side, and otherwise convert the right operand to the left's kind before picking. Thus `max(0, 2.6)` is Int32 `3` (**verified**: shown as `3` in a Dash Studio binding by the owner, reported on [#103](https://github.com/y-lohse/simhub-dash-editor/pull/103)), while `max(0.0, 2.6)` is Double `2.6`. `if` returns the selected branch unchanged, and `in` returns Boolean, using `=` semantics and stopping after the first match. The other built-ins return Double. `round` converts its digit count to Int16 (valid result 0–15) and rounds midpoints to even, assuming SimHub does not set `RoundAwayFromZero`. The OpenDash inventory lists `log` and `round` with one or two arguments, but the visitor requires two and [OpenDash's evaluator explicitly rejects one-argument `round`][od-round]. There is no evidence SimHub overrides either built-in, so we use two for both.

| Function | Argument counts | Family |
| --- | --- | --- |
| `abs` | 1 | maths |
| `acos` | 1 | maths |
| `activescreenname` | 0 | dashboard info |
| `asin` | 1 | maths |
| `atan` | 1 | maths |
| `bestsectortime` | 2 | leaderboard |
| `blink` | 3 | memory over time |
| `ceiling` | 1 | maths |
| `changed` | 2 or 3 | memory over time |
| `compareversions` | 2 | text/time |
| `cos` | 1 | maths |
| `createthreecolorsgradient` | 7 | colour |
| `createtwocolorsgradient` | 5 | colour |
| `currentlapgetsectortime` | 2 | leaderboard |
| `dashboarddirectory` | 0 | dashboard info |
| `dashboardheight` | 0 | dashboard info |
| `dashboardwidth` | 0 | dashboard info |
| `downloadstring` | 2 | hardware/system |
| `downloadstringasync` | 2 | hardware/system |
| `drivergamespecificdata` | 2 | leaderboard |
| `driversector…` | 3 | leaderboard |
| `driver…` | 1 | leaderboard |
| `exp` | 1 | maths |
| `floor` | 1 | maths |
| `format` | 2 or 3 | text/time |
| `getbestlapopponentleaderboardposition` | 1 | leaderboard |
| `getbestlapopponentleaderboardposition_playerclassonly` | 1 | leaderboard |
| `getbestsplitleaderboardposition` | 1 | leaderboard |
| `getbestsplitleaderboardposition_playerclassonly` | 1 | leaderboard |
| `getbestsplittime` | 1 | leaderboard |
| `getbestsplittime_playerclassonly` | 1 | leaderboard |
| `getcontrolleraxis` | 2 | hardware/system |
| `getcontrollerbuttonstate` | 2 | hardware/system |
| `getcontrollername` | 1 | hardware/system |
| `getcontrollerpid` | 1 | hardware/system |
| `getdeviceaccessorycolor` | 1 | hardware/system |
| `getdevicebuttoncolor` | 1 | hardware/system |
| `getdevicehardwareledcolor` | 1 | hardware/system |
| `getdeviceinstanceid` | 0 | hardware/system |
| `getdevicetelemetryledcolor` | 1 | hardware/system |
| `getdevicetypeid` | 0 | hardware/system |
| `getdevicetypename` | 0 | hardware/system |
| `gethidmessage` | 2 | hardware/system |
| `gethidmessagebyte` | 3 | hardware/system |
| `getleaderboardcarclasscolor` | 1 | leaderboard |
| `getleaderboardcarclasscount` | 0 | leaderboard |
| `getleaderboardcarclassname` | 1 | leaderboard |
| `getleaderboardcarclassopponentscount` | 1 | leaderboard |
| `getleaderboardcarclasstextcolor` | 1 | leaderboard |
| `getopponentleaderboardposition_aheadbehind` | 1 | leaderboard |
| `getopponentleaderboardposition_aheadbehind_playerclassonly` | 1 | leaderboard |
| `getopponentleaderboardposition_playerclassonly` | 1 | leaderboard |
| `getplayerleaderboardposition` | 0 | leaderboard |
| `getrpmtickvalue` | 1 | dashboard info |
| `getvalue` | ≥ 2 | indirect |
| `ieeeremainder` | 2 | maths |
| `if` | 3 | maths |
| `in` | ≥ 2 | maths |
| `isbuttonpressed` | 0 | hardware/system |
| `isdecreasing` | 2 or 3 | memory over time |
| `isincreasing` | 2 or 3 | memory over time |
| `isnull` | 1 or 2 | text/time |
| `isplayer` | 1 | leaderboard |
| `lastlapgetsectortime` | 2 | leaderboard |
| `lcase` | 1 | text/time |
| `left` | 3 | text/time |
| `log` | 2 | maths |
| `log10` | 1 | maths |
| `loopingtimer` | 1 | memory over time |
| `mapthreecolors` | 7 | colour |
| `maptwocolors` | 5 | colour |
| `max` | 2 | maths |
| `maximum` | 2 | maths |
| `min` | 2 | maths |
| `minimum` | 2 | maths |
| `padleft` | 2 | text/time |
| `pow` | 2 | maths |
| `progress` | 3 or 4 | text/time |
| `prop` | 1 | indirect |
| `rand` | 1 | memory over time |
| `readtextfile` | 1 | hardware/system |
| `repeatindex` | 0 or 1 | dashboard info |
| `replace` | 3 | text/time |
| `right` | 3 | text/time |
| `rootdashboardscreenname` | 0 | dashboard info |
| `round` | 2 | maths |
| `scroll` | 3 or 4 | memory over time |
| `secondstotimespan` | 1 | text/time |
| `sessionbestlapgetsectortime` | 2 | leaderboard |
| `setvalue` | 2 | indirect |
| `sign` | 1 | maths |
| `sin` | 1 | maths |
| `sqrt` | 1 | maths |
| `tan` | 1 | maths |
| `tcase` | 1 | text/time |
| `timesincelastevent` | 1 | hardware/system |
| `timespantoseconds` | 1 | text/time |
| `toshorttime` | 2, 3 or 4 | text/time |
| `triggeraction` | 1 | hardware/system |
| `truncate` | 1 | maths |
| `ucase` | 1 | text/time |
| `writehid` | 2 | hardware/system |

## Function reference

The entries the editor shows (`src/formula/reference-*.ts`) state behaviour without saying how sure it is; the status is here. Where the sections below describe a function, its entry follows them. The following statements are **assumed** (guesses from the name and argument count in the [OpenDash inventory][od-functions]; the [NCalc scripting wiki page][wiki-ncalc-script] does not describe these functions) and go beyond what the editor computes:

| Functions | Assumed meaning |
| --- | --- |
| `maximum(a, b)`, `minimum(a, b)` | The larger and smaller of two numbers. Listed in the function table, not implemented by the editor. |
| `downloadstring(url, refresh)`, `downloadstringasync(url, refresh)` | Text found at the address; `refresh` is the time between downloads in milliseconds; the async form downloads in the background. |
| `getcontrolleraxis(controller, axis)`, `getcontrollerbuttonstate(controller, button)` | A controller named by text; axis and button by number. |
| `getcontrollername(index)`, `getcontrollerpid(index)` | A controller by number; its name and USB product ID. |
| `getdeviceaccessorycolor`, `getdevicebuttoncolor`, `getdevicehardwareledcolor`, `getdevicetelemetryledcolor` `(led)` | The colour of the numbered light of that kind on the device. |
| `getdeviceinstanceid`, `getdevicetypeid`, `getdevicetypename` | The ID of the device, and the ID and name of its model. |
| `gethidmessage(device, report)`, `gethidmessagebyte(device, report, index)` | The latest message, or one byte of it counting from 0, from a named HID device and message type. |
| `isbuttonpressed()`, `timesincelastevent(event)` | Whether the button is pressed; time since the named event. |
| `readtextfile(path)` | The content of the file. |
| `triggeraction(action)`, `writehid(device, data)` | Run the named action; send bytes to the named device. |

## Leaderboard functions

All SimHub behavior here is **assumed**, not verified in SimHub. [OpenDash's inventory][od-functions] and [opponent calls][leaderboard-calls] give names, arities and prefix dispatch. Exact `drivergamespecificdata` is tried before the `driversector…` and `driver…` prefixes, in that order. Unknown suffixes fail with a diagnostic in the editor and are not aliases for arbitrary car fields. The [SimHub scripting][display-wiki] and [bindings][colour-wiki] pages describe TimeSpan conversion and the in-app function picker, but do not publish its leaderboard field list. The tables here cover the cited public evidence, not a version-independent list of all providers.

### Field of cars and `driver…` fields

Pass the context's `field` as a list of `LeaderboardCar` in **leaderboard row order**, best placed first. `createDefaultLeaderboardField()` supplies a fresh six-car, two-class starting field. An empty list is an empty field; ordinary properties still use `lookup`. The row argument is one-based and is not the car's scored `position` or `classPosition`: [OpenDash's race leader and iRacing notes][leaderboard-order] distinguish leaderboard index from game-scored places. The editor does not reorder the array or simulate the game. OpenDash reports that in SimHub, functions can read a [frame still being built][leaderboard-frame], unlike published game properties; editor callers provide one snapshot for the functions, independently of properties.

Every row below is **assumed**. `?` means the stored value may be `null` (not an omitted key). Integers and fractional numbers are stored as JavaScript `number` and returned as Int32 and Double respectively; durations are stored as `bigint` in 100 ns ticks and return TimeSpan. `position` and `classPosition` are required integers; `isPlayer` and `available` are required Booleans. A missing row returns null for all these calls, including `driveravailable` ([OpenDash scope and null guards][leaderboard-null]). A populated row with missing data returns its null value. A stored zero lap time returns zero TimeSpan: OpenDash reports that iRacing can publish zero before a timed lap. [Standard inputs](inputs.md) corroborate the control types for `BestLapOpponent.*`, not their exact native CLR types.

| `driver…(position)` | Car field or calculation | Type and source |
| --- | --- | --- |
| `driveravailable` | `available` (driver/row data available) | Boolean — [OpenDash values][leaderboard-values], [TeamLINQ][leaderboard-teamlinq] |
| `driverbestlap` | `bestLapTime` | TimeSpan? — [OpenDash race leader notes][leaderboard-leader], [R3E timing][leaderboard-r3e] |
| `drivercarclass` | `className` | Text? — [Donutz bindings][leaderboard-donutz], [TeamLINQ][leaderboard-teamlinq] |
| `drivercarclasscolor` | `classColor` | Colour text? — [Donutz bindings][leaderboard-donutz], [TeamLINQ][leaderboard-teamlinq]; **guess**: return text rather than a native colour object |
| `drivercarclasstextcolor` | `classTextColor` | Colour text? — [R3E styling][leaderboard-r3e-style], [TeamLINQ][leaderboard-teamlinq]; same type **guess** |
| `drivercarname` | `carName` (car model/display name) | Text? — [Donutz bindings][leaderboard-donutz], [TeamLINQ][leaderboard-teamlinq] |
| `drivercarnumber` | `carNumber` | Text? — [OpenDash values][leaderboard-values], [TeamLINQ][leaderboard-teamlinq], standard `BestLapOpponent.CarNumber` (preserves leading zeroes) |
| `drivercategory` | `category` (e.g. ACC driver category) | Text? — [TeamLINQ][leaderboard-teamlinq]; **guess**: the unprefixed provider exists; the extension documents its own function but does not label it a replacement |
| `driverclassposition` | `classPosition` (scored) | Int32 — [OpenDash order notes][leaderboard-order] |
| `drivercurrentlap` | `currentLap` (lap being driven) | Int32? — [R3E gap arithmetic][leaderboard-r3e-gaps], [TeamLINQ][leaderboard-teamlinq] |
| `drivercurrentlaphighprecision` | `currentLapHighPrecision` (laps begun plus progress, starting at zero) | Double? — [OpenDash order notes][leaderboard-order] |
| `drivercurrentlaptime` | `currentLapTime` (time elapsed this lap) | TimeSpan? — **guess** for a per-car provider name and type, by analogy with the standard `CurrentLapTime` input and recorded best/last lap providers |
| `drivercurrentsector` | `currentSector` (one-based) | Int32? — [APR sector helper][leaderboard-apr], [TeamLINQ][leaderboard-teamlinq] |
| `driverdeltatobest` | `deltaToBest` (lap delta to this driver's best) | Double? seconds — [TeamLINQ][leaderboard-teamlinq], **guess**: unprefixed provider and units; only the extension documents this name |
| `driverdeltatoplayer` | `deltaToPlayer` (lap delta to player best) | Double? seconds — [TeamLINQ][leaderboard-teamlinq], **guess** on comparison baseline and units (replacement comment and public docs disagree about the baseline) |
| `driverfronttyrecompound` | `frontTyreCompound` | Text? — [OpenDash values][leaderboard-values] |
| `drivergaptoclassleader` | `gapToClassLeader` (own class) | Double? seconds — [OpenDash class gaps][leaderboard-class-gaps], [TeamLINQ][leaderboard-teamlinq] |
| `drivergaptoclassleadercombined` | `lapsToClassLeader` and seconds to the player's class leader | Text? — [OpenDash class gaps][leaderboard-class-gaps]. **Guess**: use `gapToClassLeader` in the same class and subtract the class leader's overall gap from the car's for other classes; a missing overall leader gap is zero for this subtraction only. The first row in the player's class is its leader. No player or no usable seconds/laps gives null. |
| `drivergaptoleader` | `gapToLeader` (overall leader) | Double? seconds — [OpenDash race leader notes][leaderboard-leader], [R3E gap arithmetic][leaderboard-r3e-gaps] |
| `drivergaptoleadercombined` | `lapsToLeader` and `gapToLeader` | Text? — [OpenDash class gaps][leaderboard-class-gaps]. Both combined gaps use `+1 lap`/`+N laps` for positive counts, otherwise seconds to two decimal places with `+` on positive seconds; missing seconds then give null (**guess**). |
| `drivergaptoplayer` | `gapToPlayer` (race gap, not relative on track) | Double? seconds — [TeamLINQ][leaderboard-teamlinq]; units inferred |
| `driverid` | `id` | Text? — [TeamLINQ][leaderboard-teamlinq]; **guess**: identifier type is text |
| `driveriracingirating` | `iRating` | Int32? — [OpenDash values][leaderboard-values], [TeamLINQ][leaderboard-teamlinq] |
| `driveriscarinpit` | `inPit` (pit stall) | Boolean? — [OpenDash pit notes][leaderboard-pits], [TeamLINQ][leaderboard-teamlinq] |
| `driveriscarinpitlane` | `inPitLane` | Boolean? — [OpenDash pit notes][leaderboard-pits], [TeamLINQ][leaderboard-teamlinq] |
| `driveriscaringarage` | `inGarage` | Boolean? — [TeamLINQ][leaderboard-teamlinq] |
| `driverisplayer` | `isPlayer` | Boolean — [OpenDash values][leaderboard-values], [R3E styling][leaderboard-r3e-style] |
| `driverlapsdonesincelastpitout` | `lapsSincePitOut` | Double? laps — [OpenDash values][leaderboard-values], [TeamLINQ][leaderboard-teamlinq]; fractional count is TeamLINQ's **guess** |
| `driverlapstoclassleader` | `lapsToClassLeader` (player's class leader) | Int32? laps — [OpenDash class gaps][leaderboard-class-gaps] |
| `driverlapstoleader` | `lapsToLeader` (overall leader) | Int32? laps — [OpenDash class gaps][leaderboard-class-gaps] |
| `driverlastlap` | `lastLapTime` | TimeSpan? — [OpenDash race leader notes][leaderboard-leader], [R3E timing][leaderboard-r3e] |
| `driverlicencestring` | `licence` | Text? — [iRacing Relative bindings][leaderboard-relative], [TeamLINQ][leaderboard-teamlinq] |
| `drivername` | `name` | Text? — [Donutz bindings][leaderboard-donutz], [OpenDash values][leaderboard-values] |
| `driverpitcount` | `pitCount` | Int32? — [OpenDash values][leaderboard-values], [TeamLINQ][leaderboard-teamlinq] |
| `driverpitlastduration` | `lastPitDuration` | TimeSpan? — [TeamLINQ][leaderboard-teamlinq], replacement converts its input to TimeSpan |
| `driverposition` | `position` (scored) | Int32 — [OpenDash order notes][leaderboard-order] |
| `driverpositiongain` | `positionGain` | Int32? — [OpenDash values][leaderboard-values], [TeamLINQ][leaderboard-teamlinq] |
| `driverpositiongainclass` | `classPositionGain` | Int32? — [OpenDash values][leaderboard-values], [TeamLINQ][leaderboard-teamlinq] |
| `driverrelativedistancetoplayer` | `relativeDistanceToPlayer` | Double? — [TeamLINQ][leaderboard-teamlinq], **guess**: metres |
| `driverrelativegaptoplayer` | `relativeGapToPlayer` (relative on track) | Double? seconds — [OpenDash values][leaderboard-values], [iRacing Relative bindings][leaderboard-relative] |
| `drivershortname` | `shortName` | Text? — [OpenDash values][leaderboard-values], [iRacing Relative bindings][leaderboard-relative] |
| `driverteamname` | `teamName` | Text? — [OpenDash values][leaderboard-values] |
| `drivertrackpositionpercent` | `trackPositionPercent` (0–1) | Double? — [OpenDash race leader notes][leaderboard-leader] |

### Selector, class and sector calls

All positions returned by selectors are **overall one-based row indices**, including the class-only variants. **Assumed guesses** for editor argument conversion (the OpenDash replay uses already-evaluated integers and Booleans): indices and offsets convert to Int32, flags to Boolean using the ordinary formula conversions. Invalid conversions fail; valid but out-of-range indices or missing data are handled as below. There is no three-sector cap in the editor; each sector array is indexed by `sector - 1`, stores individual split ticks (`bigint | null` entries), and can be shorter when data is missing. **Guess**: cumulative time requires every split through that sector, otherwise null. Fastest-time selection ignores null, zero and negative timing samples and resolves ties in row order (**guess**, consistent with [OpenDash's positive-time guards][leaderboard-values]); an unavailable row can still have a recorded time. For player-based functions the first `isPlayer` row is the player; `_playerclassonly` compares its `className` exactly (including null for unclassified rows) and never falls back to all classes when there is no player (**guess**).

| Call | Assumed result, bounds and source |
| --- | --- |
| `driversectorcurrentlap(position, sector, includePrevious)` | TimeSpan or null; reads `sectors.currentLap`. [APR helper][leaderboard-apr], [TeamLINQ][leaderboard-teamlinq]. |
| `driversectorlastlap(position, sector, includePrevious)` | TimeSpan or null; reads `sectors.lastLap`. [R3E timing][leaderboard-r3e], [OpenDash opponent calls][leaderboard-calls], [TeamLINQ][leaderboard-teamlinq]. |
| `driversectorbest(position, sector, includePrevious)` | TimeSpan or null; reads `sectors.best` (per-car best individual splits, not necessarily on one lap). [APR helper][leaderboard-apr], [TeamLINQ][leaderboard-teamlinq]. |
| `driversectorbestlap(position, sector, includePrevious)` | TimeSpan or null; reads `sectors.bestLap` (splits from the driver's best lap). [TeamLINQ's replacement source][leaderboard-teamlinq-source]. For all four sector calls, missing row/sector gives null; true sums previous sectors too. The replacement is the evidence for the latter behavior. |
| `drivergamespecificdata(position, key)` | **Guess** from [name and arity][od-functions]: reads the row's `gameSpecificData` (`ReadonlyMap<string, FormulaValue>`), by exact case-sensitive text key. Returns the supplied value and kind unchanged; missing key/row gives null, non-text key fails. No game-specific key names are inferred. |
| `getplayerleaderboardposition()` | Player's overall row (Int32) or null without a player. [OpenDash opponent calls][leaderboard-calls] and [order notes][leaderboard-order]. |
| `getopponentleaderboardposition_aheadbehind(offset)`, `getopponentleaderboardposition_aheadbehind_playerclassonly(offset)` | Int32 or null. **Verified**: neighbours in the **standings** (leaderboard row order), not on track — the owner's Revision Endurance timing rows show the cars just ahead and behind in race order (reported on [#112](https://github.com/y-lohse/simhub-dash-editor/pull/112)). `0` is the player, negative is ahead, positive behind: the row `offset` places from the player's in the field (or, for the class variant, in the player's class in row order). **Guess**: unavailable cars stay in the standings; no wrap; outside the field/class or no player gives null. |
| `getopponentleaderboardposition_playerclassonly(position)` | Convert the one-based index within the player's class, in leaderboard row order, to an overall row (Int32). Null if outside that class or no player. [OpenDash class gaps][leaderboard-class-gaps], [TeamLINQ][leaderboard-teamlinq]. |
| `getbestlapopponentleaderboardposition(dummy)`, `getbestlapopponentleaderboardposition_playerclassonly(dummy)` | Int32 row of the fastest timed lap, per `bestLapTime`; class variant filters as above. Required dummy argument (commonly `0`), ignored without evaluation. **Assumed** from the [OpenDash description and throws note][od-functions]: no result fails, rather than returning null. **Guess**: this includes any snapshot with no positive timed lap, even when the field is populated. |
| `getbestsplitleaderboardposition(sector)`, `getbestsplitleaderboardposition_playerclassonly(sector)` | Int32 row of the lowest usable `sectors.best` split, or null for missing or out-of-range splits. Same class rule. [OpenDash opponent calls][leaderboard-calls] and [best split usage][leaderboard-values]; null for the position variant is a **guess**. |
| `getbestsplittime(sector)`, `getbestsplittime_playerclassonly(sector)` | TimeSpan of the same split (not cumulative), or null for missing or out-of-range splits. [OpenDash best split usage][leaderboard-values], [TeamLINQ][leaderboard-teamlinq]. |
| `getleaderboardcarclasscount()` | Int32 number of distinct named classes; 0 if empty. [TeamLINQ][leaderboard-teamlinq]; excluding null class names is a **guess**. |
| `getleaderboardcarclassname(classIndex)`, `getleaderboardcarclasscolor(classIndex)`, `getleaderboardcarclasstextcolor(classIndex)`, `getleaderboardcarclassopponentscount(classIndex)` | **Guesses** from [names and arities][od-functions]: classes are indexed from 1, in first appearance order. Name and colours are text from the first row in that class; count is Int32 and includes all its rows including the player. Outside the class list gives null for all four. |
| `isplayer(position)` | Boolean, true for the player's row, false for any other or missing row. Result and missing-row behavior are **guesses** from [name and arity][od-functions] and the `driverisplayer` flag. |
| `bestsectortime(sector, includePrevious)` | TimeSpan or null; reads session-best splits, selecting the fastest car independently by sector if cumulative. [TeamLINQ][leaderboard-teamlinq] uses session-best splits for this call. |
| `currentlapgetsectortime(sector, includePrevious)`, `lastlapgetsectortime(sector, includePrevious)` | TimeSpan or null; read the player's `sectors.currentLap` or `sectors.lastLap`. Cumulative when true; null without a player or the requested data. [TeamLINQ][leaderboard-teamlinq]. |
| `sessionbestlapgetsectortime(sector, includePrevious)` | TimeSpan or null; reads `sectors.bestLap` of the overall fastest timed lap, which is not necessarily the player's lap. [TeamLINQ][leaderboard-teamlinq] calls these the session's best-lap splits. Missing lap/sector returns null. |

[leaderboard-calls]: https://github.com/xorob0/OpenDash/blob/94993d4/packages/generator/src/opponentCalls.ts
[leaderboard-null]: https://github.com/xorob0/OpenDash/blob/94993d4/packages/generator/src/ncalc/scope.ts#L36-L48
[leaderboard-values]: https://github.com/xorob0/OpenDash/blob/94993d4/packages/dash/src/second/values.ts
[leaderboard-order]: https://github.com/xorob0/OpenDash/blob/94993d4/docs/research/simhub-dash-format.md#iracings-place-moves-only-at-the-line-and-simhub-keeps-it-that-way-2026-10-13-1063
[leaderboard-leader]: https://github.com/xorob0/OpenDash/blob/94993d4/docs/research/simhub-dash-format.md#what-the-leaderboard-says-about-the-race-leader-2026-10-10-1027
[leaderboard-class-gaps]: https://github.com/xorob0/OpenDash/blob/94993d4/docs/research/simhub-dash-format.md#the-class-leader-has-gap-functions-of-its-own-2026-09-22-212
[leaderboard-frame]: https://github.com/xorob0/OpenDash/blob/94993d4/docs/research/simhub-dash-format.md#a-function-reads-a-different-frame-from-a-property
[leaderboard-pits]: https://github.com/xorob0/OpenDash/blob/94993d4/docs/research/simhub-dash-format.md#another-cars-pit-lane-is-published-and-its-off-track-is-not-2026-10-09-388
[leaderboard-teamlinq]: https://github.com/Lovely-Sim-Racing/lovely-docs/blob/f76274af66ea25788d51ba438bee93c6afa04197/docs/functions.md
[leaderboard-teamlinq-source]: https://github.com/Lovely-Sim-Racing/lovely-docs/blob/f76274af66ea25788d51ba438bee93c6afa04197/docs/downloads/teamlinq-extensions.zip
[leaderboard-donutz]: https://github.com/DonutzAndCoffee/Donutz-Session-Dashboard/blob/914af7e6f3d0c0058298f85b7f14085865fa3bec/Me.djson
[leaderboard-relative]: https://github.com/aaronc222/iRacing-Overlays/blob/5edb8d8adf07f5c57f0bfb76751a785a586cfc76/Relative/dashboard/guysmiley222%20-%20Relative/guysmiley222%20-%20Relative.djson
[leaderboard-r3e]: https://github.com/SCarlsen7757/Simhub-R3E-Dashboard/blob/8583544af1d0109fd034d18ddb6e1c8a970af923/JavascriptExtensions/extensions.js
[leaderboard-r3e-style]: https://github.com/SCarlsen7757/Simhub-R3E-Dashboard/blob/8583544af1d0109fd034d18ddb6e1c8a970af923/JavascriptExtensions/extensions.js#L268-L291
[leaderboard-r3e-gaps]: https://github.com/SCarlsen7757/Simhub-R3E-Dashboard/blob/8583544af1d0109fd034d18ddb6e1c8a970af923/JavascriptExtensions/extensions.js#L294-L338
[leaderboard-r3e-lap]: https://github.com/SCarlsen7757/Simhub-R3E-Dashboard/blob/8583544af1d0109fd034d18ddb6e1c8a970af923/Lap.djson#L1
[leaderboard-apr]: https://github.com/teknologika/APR-Zero1/blob/be409e015ff495dd47d9d34f05d4148d5a811c03/APR%20Zero1/JavascriptExtensions/APR-Dashboard_extensions.jss.js#L551-L566

## Dashboard-info, indirect and hardware functions

All SimHub behavior in this section is **assumed**. The [OpenDash function inventory][od-functions] is the source for names and arities; it does not establish every function's result.

| Functions | Behavior and source |
| --- | --- |
| `repeatindex([depth])` | **Assumed** ([OpenDash evaluator][od-repeat] and [item model: Layer repetitions](simhub-item-model.md#serialisation-details-the-model-relies-on)): the original copy is **1** and each extra copy increments it by one. **Guess** (also made by OpenDash): depth defaults to 0 (innermost) and counts outward, so depth 1 reads the enclosing repeat. The editor takes `dashboard.repeatIndices` outermost first (as [OpenDash's scope][od-repeat-scope] does); depth converts to a non-negative Int32 and an unavailable depth fails, so does a call outside every repeated layer. The live computation supplies one number per enclosing `Layer` with extra copies; a layer without them is not a level (**assumed** from public dashboards, [item model: Repeated layers in a frame](simhub-item-model.md#repeated-layers-in-a-frame)). |
| `activescreenname()`, `rootdashboardscreenname()` | **Assumed** ([OpenDash screen-selection notes][od-screen-context], [OpenDash evaluator][od-repeat]): the root name belongs to the top-level dashboard, distinct from a widget's own screen. A variable evaluated before screen selection sees the root name from the previous frame. **Guess**: `activescreenname` is the current local screen in the dashboard or widget evaluating the formula. The caller supplies both names for the evaluation phase, using null for a known absence of a screen, not for missing context. |
| `dashboardwidth()`, `dashboardheight()`, `dashboarddirectory()` | **Assumed guesses** (names in the [OpenDash inventory][od-functions]; [item model: File format essentials](simhub-item-model.md#file-format-essentials)): read the evaluating dashboard's base width and height in pixels (Double, not scaled window dimensions) and the caller-provided containing directory (string, no path resolution). |
| `getrpmtickvalue(percent)` | **Assumed** ([AIM MXS tick-label bindings][aim-tick-labels] use 0, 50 and 100 and divide the results by 1000): returns the RPM at a percentage along the gauge scale, not current engine RPM. **Guess**: linearly interpolate from the car's configured `CarSettings_MinimumShownRPM` to `CarSettings_MaxRPM`, supplied as `dashboard.minimumShownRpm` and `dashboard.maxRpm`; results are Double, with no clamping or rounding. |
| `prop(name)` | **Assumed** ([OpenDash inventory][od-functions] and [scope notes][od-scope]): compute the property name and use the same lookup, normalization and missing-property result as `[Name]`, including for `variable.` names. **Guess**: non-string names use invariant string conversion. |
| `getvalue(key, fallback, …)`, `setvalue(key, value)` | **Assumed guesses** (inferred from the names and arities in the [OpenDash inventory][od-functions]; the [SimHub NCalc wiki][wiki-ncalc-script] describes script variables but does not document these calls): read and write a separate in-memory store per dashboard instance, not telemetry, dashboard variables or disk. Keys are invariant strings and case-sensitive. `getvalue` returns a stored value (even null) or evaluates and returns `fallback` if no entry exists; further arguments are ignored. `setvalue` replaces the entry and returns the assigned value. The editor holds nothing globally; the caller keeps `dashboard.storedValues` between evaluations to retain entries. |
| `getcontroller…`, `getdevice…`, `gethidmessage`, `gethidmessagebyte`, `isbuttonpressed`, `readtextfile`, `downloadstring`, `downloadstringasync`, `timesincelastevent` | **Assumed** from names and arities in the [OpenDash inventory][od-functions]: each supplies a value, including the async download. The editor does not implement SimHub's device access, file reads, networking or event timing: it returns the supplied test value unchanged, including null, or fails with `no test value for <call>`. No native result type or caching behavior is assumed by the editor. |
| `writehid`, `triggeraction` | **Assumed** to act on a device or dispatch an action, respectively, from names in the [OpenDash inventory][od-functions]. **Guess**: they produce null. The editor evaluates their arguments but never performs the action and ignores any test value for them. |

Editor contract: dashboard functions fail if the optional context field they read is absent. To populate the context's `hardwareValues`, use `hardwareCallKey(name, values)` from `src/formula/hardware-functions.ts` with the evaluated arguments, e.g. `getcontrollerbuttonstate("Wheel", 3)`. Only the function name is lowercased. Arguments are ordered and comma-space separated; strings use JSON quoting, and Boolean, null and Int32 arguments are untagged. Other numeric values use `kind:value`, Decimal uses `decimal:coefficient:scale`, and DateTime and TimeSpan use `kind:ticks` to keep kinds and exact values distinct. This is editor policy, not a SimHub key format.

[od-repeat]: https://github.com/xorob0/OpenDash/blob/94993d4/packages/generator/src/ncalc/functions.ts#L262-L287
[od-repeat-scope]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/packages/generator/src/ncalc/scope.ts#L47-L51
[od-screen-context]: https://github.com/xorob0/OpenDash/blob/94993d4/docs/research/simhub-dash-format.md#L274-L307
[aim-tick-labels]: https://github.com/angelalonso/sysangel/blob/98b51e0ffb3828bf5383c71b32960796a086db2f/gtr2_dashboard/simhub/DashTemplates/AIM%20MXS/Background_RPM.djson#L1399-L1574
[wiki-ncalc-script]: https://github.com/SHWotever/SimHub/wiki/NCalc-scripting/e44fc4829f5a4c2fcd728e65af4293627b10ef72

## Functions with memory over time

Pass the context's `time` with `nowMs` (finite, non-negative, monotonically increasing milliseconds on any consistent origin), a `random` source and a `memory` from `createFormulaMemory()` in `src/formula/formula-memory.ts`. Reuse the memory for successive evaluations of one binding; use separate memory for each binding and each independently evaluated copy. Replace it when the binding changes or needs to restart, including when restarting the clock. The evaluator reads no real clock or random source. A call to any of these functions with a negative or non-finite `nowMs` returns a positioned error. `rand` draws from `time.random`, a caller-owned source of samples in `[0, 1)`. These are editor API rules, not SimHub claims.

| Call | First evaluation, window, result and reset | Memory key and source |
| --- | --- | --- |
| `blink(name, delayMs, enabled)` | **Assumed** ([SimHub wiki][memory-wiki]): Boolean, false when disabled, otherwise alternates every `delayMs` milliseconds. **Assumed (guess):** the first enabled call starts on; the off phase starts exactly at `delayMs` and the on phase returns at `2 × delayMs`. Disabled calls don't start or reset the phase; re-enabling resumes the phase on the original timeline. Fresh memory restarts it. OpenDash's [approximation][memory-od-blink] also gates without resetting and starts its clock's first period on, but doesn't use the name or document SimHub's phase origin. | **Assumed** ([wiki][memory-wiki]): the name synchronizes calls. **Assumed (guess):** the name is case-sensitive, shares an origin within a binding, and each enabled call uses its supplied delay. SimHub's cross-binding/dashboard scope for blink is unknown; editor bindings don't share phases. |
| `changed(delayMs, value[, reset])` | **Assumed** ([wiki][memory-wiki], [OpenDash][memory-od-change]): returns Boolean; the first sample seeds the comparison and returns false. Each change (including a return to a previous value) restarts the window. Equality is same type and value (`Object.Equals`); null can change to/from a non-null value. **Assumed (guess, as in OpenDash):** the window includes the change instant and excludes its end, using the delay supplied on each call. **Assumed (guess):** the undocumented third argument is a Boolean reset, default false. True clears the window, records the current sample, and returns false, also when held true across calls. | **Assumed** ([OpenDash][memory-od-change]): SimHub keys history by the second argument's expression text, per dashboard according to OpenDash. The editor intentionally scopes all memory to one binding. It compares argument spelling, ignoring only outer whitespace (a **guess**); brackets, internal whitespace and grouping are significant. Use the original parsed tree so those details are available. |
| `isincreasing(delayMs, value[, reset])`, `isdecreasing(delayMs, value[, reset])` | **Assumed** ([wiki][memory-wiki], [OpenDash][memory-od-change]): same Boolean, first sample and delay behavior as `changed`, but the latest move must be strictly up or down respectively; an opposite move cancels the previous window. **Assumed (guesses, following OpenDash for the two-argument form):** end-exclusive, using the editor's NCalc comparison in the indicated direction; incomparable or null transitions don't trigger either direction. The third argument uses the same guessed reset behavior as `changed`. | **Assumed (guess, as in OpenDash):** separate histories per function and argument text, scoped in the editor as for `changed`. |
| `loopingtimer(periodMs)` | **Assumed (guess based on the name and [OpenDash arity inventory][memory-od-timer]):** Double milliseconds, zero on first evaluation, elapsed modulo the current period after that. Exactly at a period boundary the result is zero. Fresh memory restarts it. | **Assumed (guess):** independent origin per call site in each binding; no name or global clock phase. |
| `scroll(value, width, delayMs[, gap])` | **Assumed (guess based on the name and [OpenDash arity inventory][memory-od-other]):** convert the value to text and return its first `width` UTF-16 code units on the first call. If the text doesn't fit, advance the window by one code unit at each `delayMs` boundary, wrapping through the text followed by `gap` (one space by default). Fitting text is unchanged. Text changes, including changing back, restart the window immediately; changing width, delay or gap doesn't reset the origin. Fresh memory also restarts it. | **Assumed (guess):** independent origin and last text per call site in each binding. |
| `rand(max)` | **Assumed (guess based on [OpenDash arity inventory][memory-od-other] and [.NET `Random.Next(Int32)`][memory-random]):** returns an Int32 in `[0, max)` for positive `max`, or zero when `max` is zero. Every call draws a fresh sample, including the first call and repeated calls at the same time. There is no delay or reset; caller-owned random state is not affected by replacing binding memory. | **Assumed (guess):** no binding memory key for randomness. |

**Assumed (guess for undocumented conversions and invalid arguments):** delays and the period use finite Double milliseconds; the change detectors accept zero (an empty window), while the other timed calls require a positive interval. Blink enable and detector reset use the usual Boolean conversion. Blink name, scroll text and gap use invariant text conversion (null becomes empty); scroll width and `rand` maximum convert to non-negative Int32 (zero width returns empty text). An invalid argument returns a positioned error in the editor.

`progress` remains a text/time function: **assumed** ([wiki][memory-wiki]) it maps a value to 0–100 with optional steps, not elapsed time. Item blinking is separate from the `blink` formula (`simhub-item-model.md`, "Blinking in a frame").

[memory-wiki]: https://github.com/SHWotever/SimHub/wiki/NCalc-scripting/e44fc4829f5a4c2fcd728e65af4293627b10ef72
[memory-od-change]: https://github.com/xorob0/OpenDash/blob/94993d4/packages/generator/src/ncalc/functions.ts#L50-L96
[memory-od-blink]: https://github.com/xorob0/OpenDash/blob/94993d4/packages/generator/src/ncalc/functions.ts#L248-L260
[memory-od-timer]: https://github.com/xorob0/OpenDash/blob/94993d4/packages/generator/src/ncalcFunctions.ts#L138-L142
[memory-od-other]: https://github.com/xorob0/OpenDash/blob/94993d4/packages/generator/src/ncalcFunctions.ts#L83-L89
[memory-random]: https://learn.microsoft.com/en-us/dotnet/api/system.random.next?view=netframework-4.8.1

## Colour functions and colour text

- **Assumed** ([WPF `ColorConverter`][colour-converter], [`KnownColors`][colour-names], [WPF `Colors` reference][colour-list], [OpenDash’s `deepskyblue` binding][colour-opendash]): the converter recognises the 141 WPF colour names, case-insensitively (`transparent` is `#00FFFFFF`). The hex forms are `#RGB`, `#ARGB`, `#RRGGBB` and `#AARRGGBB`, with either hex case, shorthand nibble duplication and default alpha `FF`. Surrounding .NET whitespace is trimmed; names and hex cannot contain internal whitespace.
- **Assumed** ([WPF `ParseColor`][colour-parsers], [`TokenizerHelper`][colour-tokenizer], [`Color.FromScRgb`][colour-sc]): `sc#R,G,B` and `sc#A,R,G,B` use a lowercase `sc#` prefix and single-precision components. In the editor’s invariant culture, components use a dot for decimals, commas or whitespace between numbers, and may use signs and exponents; no empty components. A missing alpha is `1`. For the returned ARGB bytes, alpha is linear and RGB uses the sRGB transfer curve; channels saturate to `[0, 1]` and byte conversion rounds half up. Invariant `NaN` converts to zero; `Infinity` and `-Infinity` saturate to the corresponding endpoint. Text that overflows Single is rejected (assuming [.NET Framework `Single.Parse`][colour-single]).
- **Assumed** ([WPF `ParseColor`][colour-parsers], [SimHub wiki: Raw Result][colour-wiki]): invalid text fails conversion. The editor’s `readColorText` represents failure as `null` instead of throwing and returns `{ a, r, g, b }` bytes on success. WPF also accepts `ContextColor` given a referenced ICC profile. The editor deliberately returns `null` for that spelling rather than loading profiles ([scope decision in #78][colour-scope]).

| Function | Arguments | Editor result |
| --- | --- | --- |
| `maptwocolors` | `(value, min, max, c1, c2)` | String `#AARRGGBB` (uppercase) |
| `mapthreecolors` | `(value, min, mid, max, c1, c2, c3)` | String `#AARRGGBB` (uppercase) |
| `createtwocolorsgradient` | `(value, min, max, c1, c2)` | String `#AARRGGBB` (uppercase), not a brush (**guess**) |
| `createthreecolorsgradient` | `(value, min, mid, max, c1, c2, c3)` | String `#AARRGGBB` (uppercase), not a brush (**guess**) |

- **Assumed** ([OpenDash function inventory][od-functions], `fixtures/revision-endurance/Revision Endurance/Brake Indicator.djson`, `brake` item’s Mode 2 `BackgroundColor` formula): these are the arities and the two `map…` functions take the arguments shown, feeding a colour property. The precise return kind and spelling are a **guess**: the editor emits WPF’s ARGB hex spelling for a byte colour so the result works as formula text as well as a colour binding ([WPF `Color.ToString`][colour-sc]). OpenDash lists both `create…gradient` functions but its [evaluator][colour-od-evaluator] does not implement them. There is no return or argument-order example for them in the referenced notes or wiki. With the matching arities and value-to-gradient use of Mode 4, the editor treats `create…gradient` as aliases returning a sampled colour (**guess**), although SimHub might return a brush instead.
- **Assumed** ([Mode 4 bindings](simhub-item-model.md#bindings), [OpenDash ramp notes][colour-opendash], Revision Endurance’s translucent middle brake colour): each call samples a two- or three-stop ramp. The exact policy is a **guess**: piecewise linear interpolation in byte space independently for A, R, G, B (no alpha premultiplication), rounding to nearest with ties to even ([.NET `Math.Round`][net-round]). The ramp clamps to its endpoint colours, descends when bounds are reversed without changing which colour belongs to each bound, and takes the first colour for equal endpoints. A middle bound must lie between the endpoints, inclusive; an exact endpoint takes its endpoint colour even if it shares a bound with the middle stop.
- **Assumed** (**guess**, [.NET conversions][net-convert], [WPF colour conversion][colour-parsers], [OpenDash formula failures][od-errors]): value and bounds convert to finite Double; every colour must be a valid string in the reader’s syntax, even if the sample would not use that stop. Bad arguments fail evaluation with an editor error, not a fallback colour.

[colour-converter]: https://github.com/dotnet/wpf/blob/85d438d755e90c2dcbf51dc7d15d3746191102f2/src/Microsoft.DotNet.Wpf/src/PresentationCore/System/Windows/Media/ColorConverter.cs
[colour-names]: https://github.com/dotnet/wpf/blob/85d438d755e90c2dcbf51dc7d15d3746191102f2/src/Microsoft.DotNet.Wpf/src/PresentationCore/System/Windows/Media/Knowncolors.cs
[colour-list]: https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.colors
[colour-parsers]: https://github.com/dotnet/wpf/blob/85d438d755e90c2dcbf51dc7d15d3746191102f2/src/Microsoft.DotNet.Wpf/src/PresentationCore/System/Windows/Media/Parsers.cs
[colour-tokenizer]: https://github.com/dotnet/wpf/blob/85d438d755e90c2dcbf51dc7d15d3746191102f2/src/Microsoft.DotNet.Wpf/src/Shared/MS/Internal/TokenizerHelper.cs
[colour-sc]: https://github.com/dotnet/wpf/blob/85d438d755e90c2dcbf51dc7d15d3746191102f2/src/Microsoft.DotNet.Wpf/src/PresentationCore/System/Windows/Media/Color.cs
[colour-single]: https://learn.microsoft.com/en-us/dotnet/api/system.single.parse?view=netframework-4.8.1
[colour-wiki]: https://github.com/SHWotever/SimHub/wiki/Dash-Studio---Bindings/e44fc4829f5a4c2fcd728e65af4293627b10ef72
[colour-opendash]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/simhub-dash-format.md#L339-L422
[colour-od-evaluator]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/packages/generator/src/ncalc/functions.ts
[colour-scope]: https://github.com/y-lohse/simhub-dash-editor/issues/78#issuecomment-7874859094

## Display and text functions

All SimHub behavior in this section is **assumed**, not verified in SimHub. The editor always uses invariant culture (reflecting the owner's decision in #77). `defaultValueText(value)` and `formatValue(value, pattern)` in `src/formula/format-value.ts` are the shared display entry points, including for bindings. The latter returns text or a problem. The formula function `format` has its own null and sign rules, below.

| Behavior | Assumption and source |
| --- | --- |
| Default text | **Assumed** ([Double.ToString][display-double], [standard numeric strings][display-standard-number], [standard TimeSpan strings][display-standard-span], [standard DateTime strings][display-standard-date], [OpenDash functions][display-od-functions]): Double and Single use general notation with 15 and 7 significant digits respectively. They use exponent notation below exponent −4 or at or above the significant-digit count, with an uppercase `E`, a sign and at least two exponent digits. Trailing fractional zeros are suppressed for the binary floating types; Decimal retains its stored scale, and integers display exactly. Boolean is `True` or `False`, text is unchanged, and null is empty. TimeSpan defaults to `c` and DateTime to `G`. |
| Custom numeric patterns | **Assumed** ([custom numeric strings][display-custom-number], [OpenDash delta notes][display-od-rounding], [OpenDash formatter][display-od-format]): `0` requires a digit; `#` is optional. The first unescaped `.` sets the decimal position; `,` groups by three within the integral slots or scales by 1000 per trailing integral comma. `%` and `‰` multiply by 100 and 1000. `E`/`e` followed by optional `+`/`-` and at least one `0` writes a signed exponent (`+` forces its positive sign). Unrecognised characters are literals, as are quoted text and backslash-escaped characters; a trailing backslash contributes nothing and an unclosed quote consumes the rest. The first three `;` sections select positive, negative and zero; missing or empty sections fall back to the first, and values rounding to zero can select the zero section. Formatting rounds half away from zero after reducing Double to 15 significant digits and Single to 7, without coercing Decimal or Int64 to binary floating point. `-0.001` as `0.00` keeps its sign for Double and Decimal, but not Single. IEEE negative zero itself displays as zero. |
| Standard numeric patterns | **Assumed** ([standard numeric strings][display-standard-number], [Double.ToString][display-double]): a letter with optional precision (0–99) is a standard specifier. `C`, `E`, `F`, `G`, `N`, `P`, `R`, `D` and `X` use the invariant Framework forms, including `¤` for currency and a space before a standard `%`. `D` and `X` require an integer; `R` requires a binary floating type. An unsupported standard letter/type fails. A longer nonstandard pattern is custom, not an error merely because it contains unknown characters. Non-finite Double and Single display `NaN`, `Infinity`, or `-Infinity`. |
| TimeSpan patterns | **Assumed** ([custom TimeSpan strings][display-custom-span], [standard TimeSpan strings][display-standard-span]): `c` (`t`/`T` aliases) gives `[-][d.]hh:mm:ss[.fffffff]`; `g` gives `[-][d:]h:mm:ss[.FFFFFFF]`; `G` always includes days and seven fraction digits. Custom `d`, `h`, `m`, `s` give components, not totals, and `f`/`F` give fixed or trailing-zero-trimmed fractions truncated to the requested width. A single custom character needs `%` (e.g. `%d`). Quote or escape separators/literals; invalid tokens, malformed escapes and overlong repeats fail. Custom patterns do not emit a negative sign automatically. |
| DateTime patterns | **Assumed** ([custom DateTime strings][display-custom-date], [standard DateTime strings][display-standard-date]): date and time fields, names, era, AM/PM and fixed/optional fractions through seven digits use Gregorian invariant forms. `:` and `/` are the invariant separators, `%` introduces a single custom token, and quotes and backslashes escape literals. Unknown characters are literal in a custom pattern but unknown single-letter standards, malformed escapes and overlong fractions fail. The editor stores only ticks (see Date literals above): it formats those ticks without host timezone conversion, treats `K` as unspecified and assumes zero offset for `z`/`zz`/`zzz`. This offset fallback is a **guess** for a value without offset metadata, not a claim that SimHub always displays UTC. |

| Function | Result, nulls and invalid arguments (all **assumed**) |
| --- | --- |
| `format(value, pattern[, addSign])` | **Assumed** ([SimHub wiki][display-wiki], [OpenDash functions and formatter][display-od-functions], [formatter sign notes][display-od-format]): text or a formatting failure; null value returns null. A null pattern selects default text and text/Boolean ignore the pattern. The optional flag uses Boolean conversion (null is false; an invalid conversion fails). When true, `+` prefixes non-negative finite Double, Decimal, Int32 and Int64 values, not Single, DateTime, TimeSpan, text or Boolean. Negative numbers retain the sign/section of the selected pattern. A plus on zero is an OpenDash **guess**. |
| `isnull(value[, replacement])` | **Assumed** ([SimHub wiki][display-wiki], [OpenDash functions][display-od-functions]): one argument returns Boolean, testing actual null (not empty text or zero). Two return the value unchanged or the replacement unchanged. Reading the replacement only when needed is an OpenDash **guess**. |
| `lcase(value)`, `ucase(value)`, `tcase(value)` | **Assumed** ([OpenDash functions][display-od-functions], [.NET TextInfo.ToTitleCase][display-title]): return invariant lower-, upper- or title-case text (null becomes empty). Title case keeps uppercase acronyms and treats straight apostrophes as part of a word. The editor approximates invariant .NET Unicode case tables with non-expanding JavaScript case mappings; exact casing for unusual Unicode characters is not confirmed. |
| `left(value, start, length)`, `right(value, start, length)` | **Assumed** ([OpenDash functions][display-od-functions], [.NET Substring][display-substring]): return UTF-16 text, with null as empty. Both indices convert to Int32 (null is zero; a bad conversion fails). **Guess** from OpenDash: `left` skips `start` code units from the beginning and `right` skips them from the end, then takes up to `length` toward the other end. Negative start/length clamp to zero, oversized lengths clip, and a start at or past the end yields empty text. |
| `padleft(value, width)` | **Assumed** ([SimHub wiki][display-wiki], [.NET PadLeft][display-pad]): returns right-aligned text padded with spaces; null value is empty and null width converts to zero. A smaller width leaves the text unchanged; a negative or unconvertible Int32 width fails. The editor caps newly padded results at 1,000,000 characters to bound allocation (editor policy, not SimHub behavior). |
| `replace(value, search, replacement)` | **Assumed** ([SimHub wiki][display-wiki], [OpenDash functions][display-od-functions], [.NET Replace][display-replace]): returns text with all ordinal, case-sensitive, non-overlapping matches replaced literally. All inputs are displayed as text, so null value is empty, null replacement deletes matches, and null or empty search fails. |
| `toshorttime(value, decimals[, alwaysSign[, forceMinutes]])` | **Assumed** ([OpenDash functions][display-od-functions], [TimeSpan notes][display-od-span]): returns short time text or null for null (without evaluating remaining arguments); other non-TimeSpan values fail. Output is `s`, `m:ss` or `h:mm:ss`, with total hours, a fraction truncated to `decimals`, and a sign for negatives. Flags default to false; `forceMinutes` enables `0:ss` below one minute and `alwaysSign` enables `+` on non-negative values. Decimals convert to Int32 and clamp to 0–7; flags convert to Boolean. Null decimals/flags convert to zero/false, bad conversions fail. OpenDash's **guesses** include bare seconds below a minute, signs, clamp and out-of-type handling. |
| `timespantoseconds(value)` | **Assumed** ([OpenDash null notes][display-od-null]): TimeSpan returns Double total seconds with its sign and fractional part. All other kinds, including zero and null, return null. |
| `secondstotimespan(seconds)` | **Assumed** ([SimHub wiki][display-wiki], [OpenDash TimeSpan notes][display-od-span], [.NET TimeSpan.FromSeconds][display-from-seconds]): returns TimeSpan. Converts to Double, rounds to milliseconds with Framework's half-away-from-zero behavior and fails on bad conversions, non-finite seconds or tick overflow. Null returning null rather than a zero duration is an OpenDash **guess**. |
| `progress(start, end, current[, steps])` | **Assumed** ([SimHub wiki][display-wiki]): returns a percentage from 0 to 100 and the fourth argument makes it stepped. **Guess**: returns Double over a linear range, clamped outside the endpoints, with reversed ranges supported. The endpoints and current convert to finite Double (null converts to zero); equal endpoints fail. If present, `steps` must convert to a positive Int32; the fraction rounds down to the last completed step, with the end still returning 100. |
| `compareversions(left, right)` | **Assumed** from the [OpenDash function inventory][od-functions]. **Guess** ([.NET Version.Parse][display-version], [.NET Version.CompareTo][display-compare-version]): compares two to four nonnegative Int32 dotted components numerically, with missing build/revision before an explicit zero. Returns Int32 `-1`, `0` or `1`. Null or invalid version text fails. |

[display-wiki]: https://github.com/SHWotever/SimHub/wiki/NCalc-scripting/e44fc4829f5a4c2fcd728e65af4293627b10ef72
[display-od-functions]: https://github.com/xorob0/OpenDash/blob/94993d4/packages/generator/src/ncalc/functions.ts#L145-L240
[display-od-format]: https://github.com/xorob0/OpenDash/blob/94993d4/packages/generator/src/ncalc/dotnetFormat.ts#L113-L137
[display-od-span]: https://github.com/xorob0/OpenDash/blob/94993d4/packages/generator/src/ncalc/timespan.ts#L48-L105
[display-od-rounding]: https://github.com/xorob0/OpenDash/blob/94993d4/docs/research/simhub-dash-format.md#the-live-delta-to-the-last-lap-is-iracings-not-simhubs-2026-09-29-322
[display-od-null]: https://github.com/xorob0/OpenDash/blob/94993d4/docs/research/simhub-dash-format.md#timespantoseconds-of-a-number-is-null-and-null--0-throws
[display-double]: https://learn.microsoft.com/en-us/dotnet/api/system.double.tostring?view=netframework-4.8.1
[display-standard-number]: https://learn.microsoft.com/en-us/dotnet/standard/base-types/standard-numeric-format-strings
[display-custom-number]: https://learn.microsoft.com/en-us/dotnet/standard/base-types/custom-numeric-format-strings
[display-standard-span]: https://learn.microsoft.com/en-us/dotnet/standard/base-types/standard-timespan-format-strings
[display-custom-span]: https://learn.microsoft.com/en-us/dotnet/standard/base-types/custom-timespan-format-strings
[display-standard-date]: https://learn.microsoft.com/en-us/dotnet/standard/base-types/standard-date-and-time-format-strings
[display-custom-date]: https://learn.microsoft.com/en-us/dotnet/standard/base-types/custom-date-and-time-format-strings
[display-title]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.textinfo.totitlecase?view=netframework-4.8.1
[display-substring]: https://learn.microsoft.com/en-us/dotnet/api/system.string.substring?view=netframework-4.8.1
[display-pad]: https://learn.microsoft.com/en-us/dotnet/api/system.string.padleft?view=netframework-4.8.1
[display-replace]: https://learn.microsoft.com/en-us/dotnet/api/system.string.replace?view=netframework-4.8.1
[display-from-seconds]: https://learn.microsoft.com/en-us/dotnet/api/system.timespan.fromseconds?view=netframework-4.8.1
[display-version]: https://learn.microsoft.com/en-us/dotnet/api/system.version.parse?view=netframework-4.8.1
[display-compare-version]: https://learn.microsoft.com/en-us/dotnet/api/system.version.compareto?view=netframework-4.8.1

[grammar]: https://github.com/ncalc/ncalc/blob/v1.3.8/Grammar/NCalc.g
[wiki]: https://github.com/SHWotever/SimHub/wiki/NCalc-scripting---Language-basics/e44fc4829f5a4c2fcd728e65af4293627b10ef72
[opendash]: https://github.com/xorob0/OpenDash/blob/94993d4/packages/generator/src/ncalc/parse.ts#L11-L19
[operators]: https://github.com/ncalc/ncalc/blob/v1.3.8/Grammar/NCalc.g#L77-L205
[primary]: https://github.com/ncalc/ncalc/blob/v1.3.8/Grammar/NCalc.g#L201-L234
[values]: https://github.com/ncalc/ncalc/blob/v1.3.8/Grammar/NCalc.g#L207-L214
[identifiers]: https://github.com/ncalc/ncalc/blob/v1.3.8/Grammar/NCalc.g#L216-L246
[numbers]: https://github.com/ncalc/ncalc/blob/v1.3.8/Grammar/NCalc.g#L248-L279
[delimited]: https://github.com/ncalc/ncalc/blob/v1.3.8/Grammar/NCalc.g#L257-L279
[decode]: https://github.com/ncalc/ncalc/blob/v1.3.8/Grammar/NCalc.g#L21-L53
[escapes]: https://github.com/ncalc/ncalc/blob/v1.3.8/Grammar/NCalc.g#L281-L299
[whitespace]: https://github.com/ncalc/ncalc/blob/v1.3.8/Grammar/NCalc.g#L301-L303
[lexer]: https://github.com/ncalc/ncalc/blob/v1.3.8/Evaluant.Calculator/NCalcLexer.cs#L2020-L2217
[ncalc-numbers]: https://github.com/ncalc/ncalc/blob/v1.3.8/Evaluant.Calculator/Numbers.cs#L7-L1057
[ncalc-divide]: https://github.com/ncalc/ncalc/blob/v1.3.8/Evaluant.Calculator/Numbers.cs#L660-L1057
[ncalc-compare]: https://github.com/ncalc/ncalc/blob/v1.3.8/Evaluant.Calculator/Domain/EvaluationVisitor.cs#L35-L60
[ncalc-binary]: https://github.com/ncalc/ncalc/blob/v1.3.8/Evaluant.Calculator/Domain/EvaluationVisitor.cs#L62-L224
[ncalc-inputs]: https://github.com/ncalc/ncalc/blob/v1.3.8/Evaluant.Calculator/Domain/EvaluationVisitor.cs#L629-L665
[ncalc-lazy]: https://github.com/ncalc/ncalc/blob/v1.3.8/Evaluant.Calculator/Domain/EvaluationVisitor.cs#L233-L260
[ncalc-if]: https://github.com/ncalc/ncalc/blob/v1.3.8/Evaluant.Calculator/Domain/EvaluationVisitor.cs#L554-L593
[ncalc-builtins]: https://github.com/ncalc/ncalc/blob/v1.3.8/Evaluant.Calculator/Domain/EvaluationVisitor.cs#L263-L593
[ncalc-case]: https://github.com/ncalc/ncalc/blob/v1.3.8/Evaluant.Calculator/Domain/EvaluationVisitor.cs#L597-L619
[ncalc-expression]: https://github.com/ncalc/ncalc/blob/v1.3.8/Evaluant.Calculator/Expression.cs#L20-L45
[ncalc-options]: https://github.com/ncalc/ncalc/blob/v1.3.8/Evaluant.Calculator/EvaluationOption.cs#L8-L28
[od-values]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/packages/generator/src/ncalc/values.ts#L4-L17
[od-operators]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/packages/generator/src/ncalc/operators.ts#L6-L223
[od-scope]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/packages/generator/src/ncalc/scope.ts#L30-L77
[od-functions]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/packages/generator/src/ncalcFunctions.ts#L61-L185
[od-round]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/packages/generator/src/ncalc/functions.ts#L124-L139
[od-errors]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/simhub-dash-format.md#L1020-L1068
[od-bindings]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/simhub-dash-format.md#L489-L499
[od-short]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/simhub-dash-format.md#L371-L375
[od-variable]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/simhub-dash-format.md#L294-L301
[od-max]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/simhub-dash-format.md#L1143-L1155
[od-single]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/simhub-dash-format.md#L1167-L1177
[net-decimal]: https://learn.microsoft.com/en-us/dotnet/api/system.decimal?view=netframework-4.8.1
[net-date]: https://learn.microsoft.com/en-us/dotnet/api/system.datetime.parse?view=netframework-4.8.1
[net-convert]: https://learn.microsoft.com/en-us/dotnet/api/system.convert.changetype?view=netframework-4.8.1
[net-round]: https://learn.microsoft.com/en-us/dotnet/api/system.math.round?view=netframework-4.8.1
[net-double]: https://learn.microsoft.com/en-us/dotnet/api/system.double.parse?view=netframework-4.8.1