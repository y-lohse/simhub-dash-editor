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

The editor returns syntax only: integer and decimal nodes preserve the original token text, and each node carries a zero-based UTF-16 position. Grouping changes the tree shape without adding a node. Alias operators have a single representation in the tree. Errors are returned as a message and offset; unclosed delimiters point to the opener, and unexpected tokens or characters point to where they start.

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
