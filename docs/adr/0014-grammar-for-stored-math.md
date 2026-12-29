# 0014 — A grammar for stored math

**Status:** Proposed

**Built so far:** the eight steps of [the rollout](#rolling-it-out). Most results quoted under [Tests](#tests) come from prototypes.

## Context

A scene stores each expression as LaTeX text. MathLive displays and edits that text, the parser turns it into mathjs, and since [ADR-0013](0013-oauth-tokens-for-a-cli.md) a client can post it with no editor involved. Nothing defines which text is acceptable: the API checks only that it is ASCII, and the parser is a chain of about twenty text rewrites with no grammar behind them.

MathLive displays far more LaTeX than it keeps. When a field is edited, MathLive writes its own text back, for the part edited and often for the whole field, and some text comes back meaning something else:

| Stored                           | Written back              | What happened                                         |
| -------------------------------- | ------------------------- | ----------------------------------------------------- |
| `x y`                            | `xy`                      | a product became one name                             |
| `\sin(a(b))`                     | `\sin(ab))`               | a bracket moved (MathLive issue 3141, fixed in 0.112) |
| `\sqrt(x^2+y^2)`                 | `\sqrt{(}x^2+y^2)`        | the root covers only the `(`                          |
| `\left\lbrack1,2\right\rbrack*2` | `\left\lbrack1,2\right.2` | the bracket and the `*` are gone                      |

Other text comes back unchanged but is not what typing would have made. `[1,2,3]` is two unpaired brackets: delete the `[` and retype it, and the field holds `\left\lbrack1,2,3]\right\rbrack` (MathLive issue 3178; the fork the app uses fixes this case, upstream 0.112.1 doesn't).

Text that does not evaluate, such as `1+`, is a different matter and is fine to store: the editor shows the error, and a scene with a half-typed expression still saves.

## Decision

**Stored math has a grammar: one file that defines which LaTeX text an expression may be. Every expression the API saves is in the grammar. The API refuses the rest, the parser reports it as an error on the field, the editor lets no typing end outside it, and tests hold MathLive to it.**

The grammar is close to the text MathLive itself writes: a bracket pair is always a `\left…\right` fence, a product sign is always `\cdot`, and there are no spaces it would delete. Where stored scenes differ, the scenes are migrated; the grammar is not widened to fit them.

The grammar is about form, not meaning. `1+` has a form, and so does a call to a function nobody defined.

### What the grammar promises

- **For every string in the grammar, MathLive's rewrite of it is in the grammar and parses the same.** The rewrite is the text MathLive writes when every part of the field has been edited. This is measured, not proved (see [Tests](#tests)). The second half needs the last of the parser's four fixes below.
- It does not promise that editing after a reload is the same as never having saved. A bracket left open while typing reloads as a closed one, and the undo history is gone.
- It does not fix every MathLive typing bug. Typing `[1, 2, 3]` with the spaces leaves `\left\lbrack1,\right\rbrack2,3]`, which is in the grammar and reads as it displays: an error.

### The grammar

A parsing expression grammar, in [Peggy](https://peggyjs.org)'s notation, with no code in it. Choices are ordered, so a string has at most one reading. The two lists of names are sorted longest first, so that a name is tried before any name it starts with.

```peggy
Expr         = Scripts? (Item / Closer)* (Opener Item*)*

Item         = Atom Scripts?
Scripts      = Sub Sup? / Sup
Sub          = "_" Arg
Sup          = "^" Arg
Arg          = Braced / [0-9a-zA-Z]

Atom         = Fence / Frac / Root / Accent / Operator / Text / Cases
             / Placeholder / Function / Symbol / Escape / Char

Braced       = "{" Expr "}"
Fence        = "\\left" Delim Expr "\\right" Delim
Frac         = "\\frac" (Braced Braced / [0-9] [0-9])
Root         = "\\sqrt" (Braced / [0-9])
Accent       = "\\" ("hat" / "vec" / "bar" / "tilde") Braced
Operator     = "\\operatorname{" (Word / "\\mathrm{" Word "}") "}" !"("
Text         = "\\text{" TextChar+ "}" !"\\text{"
TextChar     = [a-zA-Z0-9] / " " !" "
Placeholder  = "\\placeholder{}"

Cases        = "\\begin{cases}" Rows "\\end{cases}"
             / "\\begin{dcases}" Rows "\\end{dcases}"
             / "\\begin{rcases}" Rows "\\end{rcases}"
Rows         = Row ("\\\\" " "? !"[" Row)*
Row          = Expr " "? "&" " "? Expr

Function     = "\\" FunctionName End !"("
Symbol       = "\\" SymbolName End
Escape       = "\\" [ $%&]
Char         = [0-9a-zA-Z.+\-/=<>,:;!?@`]
Word         = [a-zA-Z] [a-zA-Z0-9]*

Delim        = [()\[\]|.] / "\\{" / "\\}" / BracketName
Opener       = ([(\[] / "\\{" / &"\\l" BracketName) Scripts?
Closer       = ([)\]] / "\\}" / &"\\r" BracketName) Scripts?
BracketName  = "\\" ("lbrack" / "rbrack" / "lbrace" / "rbrace") End

End          = ![a-zA-Z] (" " &[a-zA-Z])?

FunctionName = "arccos" / "arccsc" / "arcsec" / "arcsin" / "arctan" / "cosh"
             / "coth" / "sinh" / "tanh" / "arg" / "cos" / "cot" / "csc" / "exp"
             / "log" / "max" / "min" / "sec" / "sin" / "tan" / "ln"
SymbolName   = "differentialD" / "doubleprime" / "varUpsilon" / "varepsilon"
             / "varLambda" / "geqslant" / "leqslant" / "varDelta" / "varGamma"
             / "varOmega" / "varSigma" / "varTheta" / "varkappa" / "varsigma"
             / "vartheta" / "Upsilon" / "epsilon" / "omicron" / "partial"
             / "upsilon" / "Lambda" / "lambda" / "varPhi" / "varPsi" / "varphi"
             / "varrho" / "Delta" / "Gamma" / "Omega" / "Sigma" / "Theta"
             / "alpha" / "delta" / "gamma" / "imath" / "jmath" / "kappa"
             / "omega" / "prime" / "sigma" / "theta" / "varPi" / "varXi"
             / "varpi" / "beta" / "cdot" / "iota" / "land" / "lnot" / "zeta"
             / "Phi" / "Psi" / "chi" / "div" / "ell" / "eta" / "geq" / "leq"
             / "lor" / "neg" / "neq" / "phi" / "psi" / "rho" / "tau" / "Pi"
             / "Xi" / "ge" / "gt" / "le" / "lt" / "mu" / "ne" / "nu" / "pi"
             / "xi"
```

This listing is a copy of `packages/math-grammar/grammar.peggy`, and a spec keeps the two equal. A change to a rule updates the listing, and is not by itself a change to this decision.

The main rules as railroad diagrams, generated from the grammar with [peggy-tracks](https://github.com/peggyjs/peggy-tracks). An expression, and what may hang off an item:

![Expr, Item, Scripts and Arg](0014/expressions.svg)

The atoms:

![Atom, Fence, Braced, Frac, Root, Accent, Operator, Function, Symbol and End](0014/atoms.svg)

Piecewise definitions:

![Cases, Rows and Row](0014/cases.svg)

Words used below:

| Word          | Means                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------- |
| fence         | a `\left…\right` pair, the bracket MathLive makes when one is typed                                           |
| plain bracket | a bracket character that is not a fence's own: the `Opener` and `Closer` rules                                |
| `Delim`       | a fence's bracket: `( ) [ ] \|`, `\{ \}`, `\lbrack \rbrack \lbrace \rbrace`, or `.` for none                  |
| `Function`    | one of 21 names after which MathLive treats a plain `(` as the start of an argument: `\sin`, `\ln`, …         |
| `Symbol`      | one of 76 other names: Greek letters, `\ell`, `\imath`, operators, relations, `\partial` and `\differentialD` |
| `End`         | the end of a command name, with a space only if a letter follows: `\pi r`, `\pi2`                             |
| `Escape`      | an escaped space, `$`, `%` or `&`: `\ `, `\$`, `\%`, `\&`                                                     |
| legacy corpus | the 316,703 distinct strings in scenes translated from math3d-react                                           |

A plain named bracket opens if its name starts with `l` and closes if it starts with `r`. A function MathLive has no command for is an `\operatorname{…}`: `abs`, `arccot`, `sech`.

Two limits sit outside the grammar: 50,000 characters and 40 levels of nesting. The longest stored string is 44,322 characters and the deepest nests 39 levels.

### Why each restriction is there

Each is a rewrite MathLive makes, or a reading the parser gets wrong, found by prototypes of the tests below.

| Rule                                                                                                                                         | Without it                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In one group, plain closers come before plain openers                                                                                        | A plain opener with its closer after it is a matched pair: `[1,2,3]` and `\sin(a(b))` above                                                                                                                                                                                                              |
| No plain space, except one between a command and a letter, one on each side of a `cases` `&`, one after its `\\`, and single ones in `\text` | MathLive deletes every other one: `x y` becomes `xy`, `\pi 3` becomes `\pi3`, `4e -5` becomes `4e-5`, `a< =b` becomes `a<=b`                                                                                                                                                                             |
| One subscript, then one superscript                                                                                                          | `x^2^3` becomes `x^{23}`; the parser reads `h^0_2` as `h^0` times `_2`                                                                                                                                                                                                                                   |
| An argument is braced; a script may take one character instead, `\frac` two digits and `\sqrt` one                                           | `\sqrt(x)` above; the parser reads `\frac1{23}` as a call to `frac1` and `\sqrt x` as a product                                                                                                                                                                                                          |
| Braces hold an argument, never a factor of their own                                                                                         | The parser reads `a{x}` as the call `a(x)` where the field shows a product, and MathLive unwraps `{\placeholder{}}`                                                                                                                                                                                      |
| No plain `(` straight after a `Function` or `\operatorname{…}`                                                                               | `\sin(x` becomes `\sin(x)`: an error becomes an expression that evaluates                                                                                                                                                                                                                                |
| `\cdot` is the one product sign: no `*`, no `\times`                                                                                         | MathLive types `\cdot` for a `*`, so a stored `*` is a second spelling; after a command it reads one as part of the command's name, so `\pi*2` shows as an error and `\left\lbrack1,2\right\rbrack*2` above loses its bracket. The parser reads `a\times b` as three names multiplied: `a`, `times`, `b` |
| A closed table of commands                                                                                                                   | MathLive gives some commands an argument (`\c x` becomes nothing), and the parser reads any unknown `\foo` as the name `foo`                                                                                                                                                                             |
| No `'`, `"`, bare `$` or `\~`                                                                                                                | `f'` becomes `f^{\prime}`, `", "` becomes `","`, `a$b$c` becomes `abc`, `a\~b` becomes `a\~`                                                                                                                                                                                                             |
| No plain `\|` and no `\vert`: a bar is a fence's                                                                                             | `\|x\|` is two bars with nothing pairing them, as `[1,2,3]` is two brackets: delete one and retype it, and the field holds `\left\|x\|\right\|`. MathLive writes a typed pair as `\left\|x\right\|`                                                                                                      |
| No spacing command but `\ `, and no `\#`                                                                                                     | The parser reads `\,`, `\:`, `\;` and `\!` as the character after the backslash, so `\left[1\,2\right]` is `[1,2]` and `5\:7` is a range; `\#` starts a comment, so `1\#+5` is `1`                                                                                                                       |
| A `cases` row has two cells, and a row after the first does not start with `[`                                                               | MathLive adds a placeholder to a one-cell row, which then fails, and reads `\\[9` as row spacing                                                                                                                                                                                                         |
| `\text` holds letters, digits and single spaces, and no two touch                                                                            | Nothing stored holds more than a word (`\text{otherwise}`). MathLive rewrites `\text{a&b}`, drops `\text{}`, and joins `\text{a}\text{b}`                                                                                                                                                                |
| No `\mathrm{…}` but inside an `\operatorname`                                                                                                | MathLive joins `\mathrm{d}\mathrm{s}`, and the parser reads `\mathrm{d}x` as `d` times `x`                                                                                                                                                                                                               |

Two things are left out because of the parser, not MathLive: a root's index (the parser reads `\sqrt[3]{x}` as `sqrt[3](x)`) and accents other than the parser's four. Tabs and newlines go the way of spaces.

### What it allows on purpose

- **An unmatched plain bracket**, as in a `)` typed with nothing open, or a pasted `0.5(1+t`. It is an error like `1+`, inside a group too (the parser's first fix below).
- **A missing bracket.** `\left.` and `\right.` are what MathLive writes when one side of a fence is deleted. The parser reports one as an error.
- **Brackets that don't match in kind**, `\left(1,2\right\rbrack`: MathLive writes them, and they are an error (the parser's second fix below).
- **A script with nothing before it**, as in `^2` or `x^{^2}`: typing `^` twice makes one.
- **Either spelling of an argument, a bracket or a function name**: `x^2` and `x^{2}`, `\left[` and `\left\lbrack`, `\operatorname{abs}` and `\operatorname{\mathrm{abs}}`. MathLive writes one of each pair and keeps the other.

### Where it is enforced

- **One package, `packages/math-grammar`**, holds the grammar file, a copy of it as JSON, and a small reader: an interpreter that checks text against the JSON. The parser, the editor and the CLI can each use it alone. Peggy checks the grammar file and draws the diagrams, and is not shipped.
- **The parser** checks the text of each `lhs`, `rhs` and parameter before its own rules and reports text outside the grammar as an error, so the field is marked before anyone saves. It skips the sides the app writes itself (`appWritten`). A check takes about 36 µs on average over the corpus, and 40 ms for a string at the length limit.
- **The API** checks every math field of a scene, parameters and slider ranges included, in a request's body, on every save and in every response, so it never returns text outside the grammar. The check is a validator on the schema's type for math text. Only the legacy translator skips it, while it builds a scene from text it has yet to rewrite; it checks the result. It reads the same JSON with a reader of its own in Python (`webserver/scenes/math_grammar`): about 0.04 ms a string on average. The JavaScript reader interprets the JSON; this one compiles it into closures at import, and at each choice tries only the alternatives that can start with the next character. In Python each of the two makes a check about three times as fast. The limit of 40 nested groups is at most about 540 nested calls there, inside CPython's default of 1,000. A character outside ASCII is refused before anything else is checked, so a position and the length limit are the same numbers in both readers, though JavaScript counts a string in UTF-16 units and Python in code points. A string at the length limit takes up to 0.08 seconds there. Nothing in the check bounds the math in one request: the 256 KiB limit on a request's body does, at about 0.3 seconds a check, and a save makes three: of the body, the saved scene and the response. The webserver deploys without `packages/`, so it holds its own copy of the JSON. The grammar package generates it, and CI fails when it is out of date, as it does for the API clients.
- **A refused save names the item by its position in the scene, the field and the position in the text, with the text around it.** A 422 lists at most 20 errors of any kind. The editor's message names the first item and field, which the parser has already marked, and the field's tooltip says that the scene cannot be saved until it is fixed; the CLI prints the answer.
- **The editor keeps typing inside the grammar.** In a field that starts inside it, no sequence of keys ends outside it, apart from a paste, once the next key is pressed or the field loses focus. The grammar is not widened for this.
  - An edit that would take a field out of the grammar is undone, and a notice beside the field says so. A deletion is first tried a little wider: in `x^2y^3`, deleting the `y` would join two scripts, so its script goes too. Undo and redo step past text outside the grammar that the field never held.
  - A key whose character has no form where the caret is, a `"` in math or a `*` inside `\text`, is undone like any other edit. That ends MathLive's run of shortcut letters: `si#n` gives the letters `sin`, not `\sin`. Text inserted at once, as by an input method, is undone whole: undone from its first refused character, `sin(x)` would leave `sin(x`.
  - A `'` is undone too: the grammar takes the `^{\prime}` it writes, but the parser reads no primes.
  - So is a `×`, and its notice names `*` and `cross`. Written `\cdot`, `[1,2,3]×[4,5,6]` would be 32, the dot product, and once stored nothing would tell it from a dot product that was meant.
  - Other characters do not stay as typed: a `*` in math is written `\cdot`, and a `²` as the script `^{2}`. MathLive writes a `²` as the separate symbols of `^{2}`, and undoing the deletion of any one of them would leave Backspace doing nothing.
  - The caret stays out of a function's name, because typing there breaks the name: a `t` typed before the `s` of `\operatorname{abs}` gives `\operatorname{\mathrm{ab}\mathrm{t}\mathrm{s}}`, outside the grammar. Undoing that key, or a wider grammar, would not do. The last caret position inside a name is drawn where the one after it is, so a `(` meant to follow the name would go into it. Keys therefore cross, select and delete a name whole, though deleting one letter would leave a name.
  - A paste is rewritten, then kept even if it is still outside the grammar: undone, the pasted text would be lost. `g(t)` becomes `g\left(t\right)`, `[1,2,3]` becomes `\left[1,2,3\right]`, and `2*t` becomes `2\cdot t`. Braces that hold no argument become parentheses, `1/{x+1}` to `1/\left(x+1\right)`, since `1/x+1` would be another value. A space between two names becomes `\cdot`, since `x y` without it is the name `xy`. The space is left where that could change the value: after a division (`k/t u`) or a function with no brackets (`\sin x y`). A paste already inside the grammar is left as it came. One still outside goes in as MathLive spells it, `2 é + 1` as `2é+1`, so that an error about it matches what the field shows. A field left outside takes any edit until it is inside again, or it could not be corrected a key at a time.
    - A paste kept outside the grammar shows an error: `é` does, and so do the `\times` a `×` becomes and `\mathrm{e}^2`.
    - One limit: brackets in a pasted `\text{}` split the text (`x\text{if (x)}` becomes `x\text{if }\left(\text{x}\right)`).
- **MathLive is installed from a fork, `@math3d/math-live`**, for what the app cannot change from outside: how a typed bracket finds its partner, how the virtual keyboard's Paste key pastes, that a field still reports edits after a paste fails inside MathLive, and that no two keyboard keys, or symbols in a field, share an ID (sharing one, a key types the other's text). Upstream leaves a parenthesis typed after a decimal plain (`2.5cos(2x)` gives `2.5\cos(2x)`, and the `)` of `0.5(x^a)` lands inside the script), and one typed directly inside bars (`|sin(x)|`). In the fork each is a fence. In Chrome, upstream's Paste key inserts the clipboard's text with no paste event, so the app could not rewrite it; in the fork it goes through MathLive's own paste. Its changes are small and written to be merged upstream.
- **Other app text comes inside**: the key bindings, inline shortcuts and virtual-keyboard keys that insert text outside the grammar are changed or removed, MathLive's rewrite of `1e3` as `1\times10^{3}` after a pause is turned off, and the item defaults and seed scenes are written in the grammar's form. `\ell` joins the table; an `ell` shortcut and a keyboard key for it are planned.
- **The legacy translator makes four migrations, and refuses a scene they leave outside the grammar.** It turns a math3d-react scene into this app's form on every read. It fences the plain parentheses that remain, nearly all on the left side of a definition (`f(x)` becomes `f\left(x\right)`); it removes the spaces that change nothing, which are those beside an operator, bracket or comma, around a command, and at either end, and writes one between two names or numbers, `2 x`, as `2\ x`, still a product; and it writes every `*` as `\cdot`. Three of the 2,075 corpus strings with a `*` hold `2.*b`, a decimal `2.` times `b` that mathjs reads as an elementwise product; they become the ordinary product, the same value for the scalars they hold. A command the grammar doesn't have becomes a name, `\hbar` to `\operatorname{hbar}`: math3d-react read each command as the name without its backslash, and some scenes define `\hbar` or `\nabla\left(f,x\right)`. One that no scene defines, such as `\int`, is an undefined name in both apps. If any text is still outside, opening the scene is a 404, as it is for math that isn't ASCII, and math3d-react's data is kept.
- **Scenes saved by this app get the first three as a data migration**, as migration 0029 did for brackets, because the translator never runs for them. A second one runs with the parser's check, for scenes saved before the editor's part. It makes the same three, then fences square brackets as 0029 did, because a `[1,2,3]` pasted since 0029 is still plain. It also drops the spaces those leave in a pasted `x ^ 2` or `2 * 3`. A pasted `2 x`, `x y` or `x ^ 10` stays an error, because dropping or replacing that space can change the value (`2 e-1`, `a/2 x`, `x^10`). `manage.py audit_math_grammar` lists the fields still outside the grammar.
- **The parser gets four fixes**, each for text in the grammar that its rules alone misread:
  - a plain bracket is an error. The grammar leaves it no partner in its own group, and the rules paired it across groups: `\sqrt{4)+(2}` read as `sqrt(4)+(2)`;
  - a fence whose two brackets are not partners is an error. The rules take a brace for a parenthesis, so `\left(1+2\right\}` read as `(1+2)`, and a fence facing the wrong way pairs across groups, so `\sqrt{4\left)+\right(2}` read as `sqrt(4)+(2)`;
  - `\lbrace` and `\rbrace`, which read as names, read as `\{` and `\}` do. MathLive writes a typed `{` as `\left\lbrace`, so a typed `{1+2}` is 3, as a stored `\left\{1+2\right\}` is;
  - a `cases` multiplies as any two things written side by side do, whatever is before it: `1/x\begin{cases}…` divides by the product, as `1/x\sqrt{9}` does. After most names it was an explicit product, `(1/x)` times the cases, and after some (`x2`, `\ell`) a call. After a function's name it reads as a `\sqrt` does there too: `\sin\begin{cases}…\end{cases}^2` is the sine of the square, and `\max\begin{cases}…` is an error asking for parentheses.

### Tests

1. **MathLive keeps what the grammar accepts.** For each string in the grammar, MathLive's rewrite is in the grammar and parses the same. Run in Node on every PR, and so on a MathLive upgrade, over the package's examples and 5,000 strings generated from the grammar: the first half in the grammar package, the second in the parser's, which depends on it. The legacy corpus is not in the repository; a script run by hand covers it.
2. **The app writes inside the grammar.** Every item default, virtual-keyboard key and inline shortcut, and every key binding that inserts text, in Vitest; every seed scene, in pytest.
3. **No key sequence ends outside the grammar.** Playwright tests on the app's own field, beside those in `mathfield.test.ts`, with real keys (MathLive's simulated typing gives other text): after each key of a fixed set of sequences the field's text is in the grammar; and for an edit that is undone or rewritten, the caret, undo and redo, and a paste. Sequences drawn at random are not in CI; a script run by hand covers them.
4. **The migrations keep the meaning.** Every corpus string they change parses the same before and after, but for the three with `.*`, whose value is the same. Text the parser refuses beforehand, with a command or a space the grammar doesn't have, is compared with math3d-react's values instead.
5. **The readers agree.** The package's reader gives the answer and the position of a parser Peggy builds from the same file, on the examples and 2,000 texts made by changing them a little, on every PR. The Python reader gives the package's reason and position on fixtures the package generates.
6. **Editing loaded text.** For each of the four kinds of bracket, `( )`, `[ ]`, `{ }` and `| |`, delete and retype each side of a loaded fence, with real keys: the result is in the grammar and parses the same. This is the bracket bug of the Context, which test 1 cannot see.

Beside the tests, the editor counts in Sentry each edit it refuses and each paste that takes a field out of the grammar, with the text around the failure. Letters and digits in that text are masked, except in the grammar's commands, in environments' names and in what the grammar stopped at. The API counts each field it refuses: its item's type, the field, the reason, the position, the text around the failure masked in the same way, and whether the request had a bearer header, which tells the CLI's requests from the editor's.

Where the grammar above stands, with MathLive 0.111.4. The rewrite was measured by calling MathLive's LaTeX parser in Node, which MathLive does not export, checked against a real field on 24 strings:[^results]

- **Legacy corpus:** the first three migrations leave about 315,670 distinct strings, all but 110 of them in the grammar. MathLive's rewrite of each one inside is in the grammar and parses the same. The first two migrations change how no string parses; the `*` one changes the three with `.*`.
- **Generated:** 360,000 strings from this grammar, through a field in Chromium: none left the grammar, and 25 read differently, each the `cases` product that is the parser's fourth fix. Another 360,000 went through the field in jsdom that CI uses, from a generator that writes more text that parses (about 64,000): none left the grammar, 185 read differently before the four fixes, and none does with them.
- **Typing, before the editor's step:** in 549 key sequences, the final states outside the grammar are a prime after a prime or a script, `"`, a non-ASCII character, a lone `*` (the app's shortcut writes a space before its `\cdot`), `a~b`, a typed `#`, `1e3` after a pause, and the `arccot`, `csch` and `sech` shortcuts. The parser's rules alone read four of them: `a~b` as a product, `\#` as the start of a comment, `1\times10^{3}` as `1` times the cube of a name, `times10`, and the three functions as functions.

### Rolling it out

1. The grammar package, with test 1 on its examples and the first half of test 5.
2. The item defaults and the seed scenes, which depend on nothing else.
3. The translator's three migrations and the data migration, with test 4. They write text the parser reads today, so they need nothing above.
4. The editor: no key sequence ends outside the grammar, and what the app inserts is inside it, with tests 2, 3 and 6 and the two Sentry counters.
5. The parser's check, a second data migration for scenes saved since the first, and the audit, with the Python reader and so the second half of test 5.
6. The parser's four fixes, with the rest of test 1.
7. The API refuses text outside the grammar and counts each refusal in Sentry. The editor's message for a failed save names the item and the field. It ships only once tests 2 and 3 pass in full, so that nothing typed is refused.
8. The translator's fourth migration, for commands the grammar doesn't have. A legacy scene still outside the grammar is refused, and the API checks every save and every response as well as each request.

Steps 1 to 7 ship in one release, and two costs of that are accepted, because few people use this app until math3d.org moves to it:

- A tab still open on the editor from before step 4 can hold `f(x)` or `2*x`, typed there. Its saves are refused, and a reload brings the text back as a draft.
- An unsaved draft stays in the browser for 7 days and no migration reaches it, so one from before step 4 can show errors when restored. Its save is refused until those fields are typed again.

### Changing the grammar later

- **Nothing stores a grammar version yet.** A missing version means 1. The first change that makes stored text invalid adds a version to the request body and to drafts, because old text can still arrive from an open tab, a draft or a file given to the CLI.
- **The two readers know only the kinds of node this grammar uses**: literals, classes, sequences, choices, repeats and lookaheads. Generating refuses a grammar that uses another (a case-insensitive literal, say); allowing one is a change to both readers.
- **Widening it is cheap and narrowing it is not.** To widen: edit the grammar file and its examples, regenerate, and the MathLive spec has to pass. To narrow: also a migration, in the translator and for saved scenes, shown on the corpus to keep every parse, and the editor stops writing the old form first.
- **For legacy scenes a change to the grammar is a change to the translator.** Scenes saved by this app get a data migration, checked against the grammar on both sides.

## Consequences

- **A save can be refused.** The parser has marked the field by then, so in the editor the refusal is never the first notice. From the editor it means a paste the field could not refuse, or a MathLive behaviour test 3 has not met; each refusal is reported, so the test can be taught it.
- **Whoever writes LaTeX outside the editor writes this dialect.** `\sin(x)`, `f(x)=x^2`, `a + b` and `2*x` are refused; `\sin\left(x\right)`, `f\left(x\right)=x^2`, `a+b` and `2\cdot x` are stored. The refusal gives the position. A client may tidy its own input before posting; the API does not.
- **38 of 102,532 legacy scenes don't open** (87 views in all) because some text in them is outside the grammar: quoted strings (`"C4"`), primes, `\mathbb{R}`, `\sqrt[3]{x}` and a few others. In 34 of them only one item is at fault. Another 70 don't open because of math that isn't ASCII.
- **5 fields of this app's own scenes stay outside too**, in 4 of the 103 scenes in a copy from 2026-12-13. Each is a root with a fence where its braces belong, `\sqrt\left(x\right)`, which the parser's rules read. All four are QA seed scenes whose files already hold `\sqrt{x}`, and none opens until its file is loaded again.
- **The parser's first two fixes turn 8 more legacy strings from read to error**, in 21 scenes (49 views), and none in this app's own scenes. They are inside the grammar, such as `\left[\left[1,2,3],[4,5,6\right]\right]`.
- **The example scenes are a third of all legacy views**, and they are seed files, which the translator never touches. Their text is edited by hand, so each edit is checked for meaning as well as form.
- **A command is in the table or it is refused.** A new shortcut whose command is missing fails test 2.
- **A data migration is not checked**, nor is any other write that skips the model's validation. A scene one leaves outside the grammar is a server error when opened, so a migration that writes math needs `audit_math_grammar` run after it.
- **The tests are evidence, not proof**, and they cover the MathLive version they ran on. A typing bug that leaves valid text with the wrong meaning passes all of them.
- **The two readers are ours to maintain.** A spec holds the JavaScript one to Peggy's parser, and a test holds the Python one to its answers. The JavaScript one overflows the stack at about eight times the limit of 40 nested groups.
- **The grammar could give the parser a tree to read.** The reader answers yes or no today; one that also labels what each rule read gives a tree. One function from that tree to mathjs would replace the parser's text rules, remove their ordering, and make two spellings of one tree mean the same by construction. It is not decided here, and until then what text means is still the parser's chain of rules.

## Alternatives considered

- **A wider grammar that needs no migration**: plain parentheses may pair, and a space may follow a comma. It passes the same tests on the corpus and on generated strings, and needs no editor repair. It keeps two spellings of a parenthesis for good, and it needs a rule of its own for a parenthesis after a function name, where MathLive drops a nested `(`. It is the fallback if the strict grammar proves a problem in use: widening later needs no migration, and narrowing does, which is the case for starting strict.
- **Peggy's generated parser.** Generated ahead of time it is 3,000 lines to commit, and built at run time it uses `eval`, which the app's Content-Security-Policy forbids. Its failure position leaves out a failed `!`, so the position takes a second pass, and Python needs a reader of its own either way.
- **A list of checks with no grammar.** Each rule above could be a regex. A list has no definition of what is accepted, so nothing can be generated from it, tested for closure, or migrated.
- **Tidy what arrives, then check it.** The migrations could run on every save, so a posted `a + b` is stored as `a+b`. The API would then store text other than what it was sent, and a tidy that is wrong changes a reading without anyone seeing it. A client may tidy its own input.
- **Store only what evaluates.** Typing passes through text that does not evaluate, so the draft kept across sign-in has to hold it, and users save a broken scene to send with a bug report.
- **Store whatever arrives, and mark text outside the grammar as an error.** Saves never fail, and the editor is protected as well. But the exceptions are then open-ended, and a later migration has no definition of the text it must read; refusing leaves none. A report-only stage first would store that same text, and until math3d.org moves to this app too few scenes are saved for it to report much.
- **MathJSON as the stored format.** MathLive 0.111 no longer reads or writes it; loading it goes through LaTeX text, so the bracket problem remains; `xy` becomes a product; and `(1+2` keeps only an error.
- **Run the JavaScript parser inside Django.** It works (quickjs-ng gave Node's answers on 1,092 strings), but a check of form does not need it.
- **Our own expression parser in place of mathjs's.** The grammar is ours; operator precedence stays mathjs's, pinned by its version. Nothing found so far needs more.

[^results]: The corpus run put the 315,453 strings inside the grammar of at most 3,000 characters through the rewrite: 25,906 changed, none left the grammar and none parsed differently; 107 longer ones were skipped. Of the 132,957 strings MathLive wrote back in a browser in the audit's fourth pass, none that the grammar accepted before its last tightening is refused now, once a `*` is written `\cdot`. Generated: three seeds of 120,000 strings of up to 70 characters, from a generator that reads the package's JSON. Typing: 4,219 states, of which 53 are outside, most of them `0.5\sin(` before its closing parenthesis. In Chromium, in the app's own field, the repair kept the caret in seven sequences, and undo and redo stepped past the plain state in two. A Python reader of 63 lines gave the package's reason and position on 60,012 strings. The test in CI uses `setValue` and `getValue("latex-unstyled")` on a field in jsdom. Earlier runs, on a slightly wider grammar, put about 1.7 million generated and mutated strings through the rewrite with the same result.
