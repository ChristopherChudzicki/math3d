# 0014 — A grammar for stored math

**Status:** Proposed

## Context

A scene stores each expression as LaTeX text. MathLive displays and edits that text, the parser turns it into mathjs, and since [ADR-0013](0013-oauth-tokens-for-a-cli.md) a client can post it with no editor involved. Nothing defines which text is acceptable: the API checks only that it is ASCII, and the parser is a chain of about twenty text rewrites with no grammar behind them.

MathLive displays far more LaTeX than it keeps. When a field is edited, MathLive writes its own text back, for the part edited and often for the whole field, and some text comes back meaning something else:

| Stored                           | Written back              | What happened                         |
| -------------------------------- | ------------------------- | ------------------------------------- |
| `x y`                            | `xy`                      | a product became one name             |
| `\sin(a(b))`                     | `\sin(ab))`               | a bracket moved (MathLive issue 3141) |
| `\sqrt(x^2+y^2)`                 | `\sqrt{(}x^2+y^2)`        | the root covers only the `(`          |
| `\left\lbrack1,2\right\rbrack*2` | `\left\lbrack1,2\right.2` | the bracket and the `*` are gone      |

Other text comes back unchanged but is not what typing would have made. `[1,2,3]` is two unpaired brackets: delete the `[` and retype it, and the field holds `\left\lbrack1,2,3]\right\rbrack` (MathLive issue 3178).

Text that does not evaluate, such as `1+`, is a different matter and is fine to store: the editor shows the error, and a scene with a half-typed expression still saves.

## Decision

**Stored math has a grammar: one file that defines which LaTeX text an expression may be. Every expression the API saves is in the grammar. The API refuses the rest, the parser reports it as an error on the field, and tests hold MathLive to it.**

The grammar is close to the text MathLive itself writes: one spelling for a bracket pair, and no spaces it would delete. Where stored scenes differ, the scenes are migrated; the grammar is not widened to fit them.

The grammar is about form, not meaning. `1+` has a form, and so does a call to a function nobody defined.

### What the grammar promises

- **For every string in the grammar, MathLive's rewrite of it is in the grammar and parses the same.** The rewrite is the text MathLive writes when every part of the field has been edited. This is tested, not proved (see [Tests](#tests)).
- It does not promise that editing after a reload is the same as never having saved. A bracket left open while typing reloads as a closed one, and the undo history is gone.
- It does not fix MathLive's typing bugs. Typing `[1, 2, 3]` with the spaces leaves `\left\lbrack1,\right\rbrack2,3]`, which is in the grammar and reads as it displays: an error.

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
             / "\\mathrm{" Word "}" !"\\mathrm{"
Text         = "\\text{" TextChar+ "}" !"\\text{"
TextChar     = [a-zA-Z0-9'()+,\-./:;<=>?@`|] / " " !" " / "\\" [&_#!%${}]
Placeholder  = "\\placeholder{}"

Cases        = "\\begin{cases}" Rows "\\end{cases}"
             / "\\begin{dcases}" Rows "\\end{dcases}"
             / "\\begin{rcases}" Rows "\\end{rcases}"
             / "\\left\\{\\begin{array}{ll}" Rows "\\end{array}\\right."
Rows         = Row ("\\\\" " "* !"[" Row)*
Row          = Expr " "* "&" " "* Expr

Function     = "\\" FunctionName End !"("
Symbol       = "\\" SymbolName End
Escape       = "\\" [ $%&]
Char         = [0-9a-zA-Z.+\-*/=<>,:;!?|@`]
Word         = [a-zA-Z] [a-zA-Z0-9]*

Delim        = [()\[\]|.] / "\\{" / "\\}" / BracketName
Opener       = ([(\[] / "\\{" / &"\\l" BracketName) Scripts?
Closer       = ([)\]] / "\\}" / &"\\r" BracketName) Scripts?
BracketName  = "\\" ("lbrack" / "rbrack" / "lbrace" / "rbrace" / "vert") End

End          = ![a-zA-Z*] (" " &[a-zA-Z])?

FunctionName = "arccos" / "arccsc" / "arcsec" / "arcsin" / "arctan" / "cosh"
             / "coth" / "sinh" / "tanh" / "arg" / "cos" / "cot" / "csc" / "exp"
             / "log" / "max" / "min" / "sec" / "sin" / "tan" / "ln"
SymbolName   = "differentialD" / "doubleprime" / "varUpsilon" / "varepsilon"
             / "varLambda" / "geqslant" / "leqslant" / "varDelta" / "varGamma"
             / "varOmega" / "varSigma" / "varTheta" / "varkappa" / "varsigma"
             / "vartheta" / "Upsilon" / "epsilon" / "omicron" / "partial"
             / "upsilon" / "Lambda" / "arccot" / "lambda" / "varPhi" / "varPsi"
             / "varphi" / "varrho" / "Delta" / "Gamma" / "Omega" / "Sigma"
             / "Theta" / "alpha" / "delta" / "gamma" / "imath" / "jmath"
             / "kappa" / "omega" / "prime" / "sigma" / "theta" / "times"
             / "varPi" / "varXi" / "varpi" / "beta" / "cdot" / "csch" / "iota"
             / "land" / "lnot" / "sech" / "zeta" / "Phi" / "Psi" / "chi" / "div"
             / "ell" / "eta" / "geq" / "leq" / "lor" / "neg" / "neq" / "phi"
             / "psi" / "rho" / "tau" / "Pi" / "Xi" / "ge" / "gt" / "le" / "lt"
             / "mu" / "ne" / "nu" / "pi" / "xi"
```

The same rules as railroad diagrams, generated from the grammar with [peggy-tracks](https://github.com/peggyjs/peggy-tracks). An expression, and what may hang off an item:

![Expr, Item, Scripts and Arg](0014/expressions.svg)

The atoms:

![Atom, Fence, Braced, Frac, Root, Accent, Operator, Function, Symbol and End](0014/atoms.svg)

Piecewise definitions:

![Cases, Rows and Row](0014/cases.svg)

Words used below:

| Word          | Means                                                                                                            |
| ------------- | ---------------------------------------------------------------------------------------------------------------- |
| fence         | a `\left…\right` pair, the bracket MathLive makes when one is typed                                              |
| plain bracket | a bracket character outside any fence: the `Opener` and `Closer` rules                                           |
| `Delim`       | a fence's bracket: `( ) [ ] \|`, `\{ \}`, `\lbrack \rbrack \lbrace \rbrace \vert`, or `.` for none               |
| `Function`    | one of 21 names after which MathLive treats a plain `(` as the start of an argument: `\sin`, `\ln`, …            |
| `Symbol`      | one of 80 other names: Greek letters, `\ell`, `\imath`, operators, relations, `\partial`, `\differentialD`       |
| `End`         | the end of a command name, with a space only if a letter follows: `\pi r`, `\pi2`                                |
| `Escape`      | an escaped space, `$`, `%` or `&`: `\ `, `\$`, `\%`, `\&`                                                        |
| legacy corpus | the 316,703 distinct strings in scenes translated from math3d-react, and 132,624 more that MathLive made of them |

Two limits sit outside the grammar: 50,000 characters and 100 levels of nesting. The longest stored string is 44,322 characters and the deepest nests 39 levels.

### Why each restriction is there

Each is a rewrite MathLive makes, or a reading the parser gets wrong, found by the tests below.

| Rule                                                                                                                    | Without it                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In one group, plain closers come before plain openers                                                                   | A plain opener with its closer after it is a matched pair: `[1,2,3]` and `\sin(a(b))` above                                                                                        |
| No plain space, except between a command and a letter, beside a `cases` `&`, after its `\\`, and single ones in `\text` | MathLive deletes every other one: `x y` becomes `xy`, `\pi 3` becomes `\pi3`, `4e -5` becomes `4e-5`, `a< =b` becomes `a<=b`                                                       |
| One subscript, then one superscript                                                                                     | `x^2^3` becomes `x^{23}`; the parser reads `h^0_2` as `h^0` times `_2`                                                                                                             |
| An argument is braced; a script may take one character instead, `\frac` two digits and `\sqrt` one                      | `\sqrt(x)` above; the parser reads `\frac1{23}` as a call to `frac1` and `\sqrt x` as a product                                                                                    |
| Braces hold an argument, never a factor of their own                                                                    | The parser reads `a{x}` as the call `a(x)` where the field shows a product, and MathLive unwraps `{\placeholder{}}`                                                                |
| No plain `(` straight after a `Function` or `\operatorname{…}`                                                          | `\sin(x` becomes `\sin(x)`: an error becomes an expression that evaluates                                                                                                          |
| No `*` straight after a command                                                                                         | MathLive reads the `*` as part of the command's name: `\pi*2` shows as an error, and `\left\lbrack1,2\right\rbrack*2` above loses its bracket. `\pi\cdot2` is the product          |
| A closed table of commands                                                                                              | MathLive gives some commands an argument (`\c x` becomes nothing), and the parser reads any unknown `\foo` as the name `foo`                                                       |
| No `'`, `"`, bare `$` or `\~`                                                                                           | `f'` becomes `f^{\prime}`, `", "` becomes `","`, `a$b$c` becomes `abc`, `a\~b` becomes `a\~`                                                                                       |
| No spacing command but `\ `, and no `\#`                                                                                | The parser reads `\,`, `\:`, `\;` and `\!` as the character after the backslash, so `\left[1\,2\right]` is `[1,2]` and `5\:7` is a range; `\#` starts a comment, so `1\#+5` is `1` |
| A `cases` row has two cells, and a row after the first does not start with `[`                                          | MathLive adds a placeholder to a one-cell row, which then fails, and reads `\\[9` as row spacing                                                                                   |
| `\text` holds a fixed set of characters; no two touch                                                                   | MathLive rewrites `\text{a&b}`, drops `\text{}`, and joins `\text{a}\text{b}` and `\mathrm{d}\mathrm{s}`                                                                           |

Two things are left out because of the parser, not MathLive: a root's index (the parser reads `\sqrt[3]{x}` as `sqrt[3](x)`) and accents other than the parser's four. Tabs and newlines go the way of spaces.

### What it allows on purpose

- **An unmatched plain bracket**, as in `0.5(1+t` or a stray `)`. Typing passes through such text, and it is meant to be an error like `1+`. Inside a group the parser reads one today, which is one of its fixes below.
- **A missing bracket.** `\left.` and `\right.` are what MathLive writes when one side of a fence is deleted. The parser reports one as an error.
- **Brackets that don't match in kind**, `\left(1,2\right\rbrack`: MathLive writes them, and they are meant to be an error. The parser reads one with a brace today, also fixed below.
- **A script with nothing before it**, as in `^2` or `x^{^2}`: typing `^` twice makes one.
- **Either spelling of an argument, a bracket or a function name**: `x^2` and `x^{2}`, `\left[` and `\left\lbrack`, `\operatorname{abs}` and `\operatorname{\mathrm{abs}}`. MathLive writes one of each pair and keeps the other.
- **A pasted piecewise definition**, `\left\{\begin{array}{ll}…\end{array}\right.`, which the parser reads as `cases`.

### Where it is enforced

- **One package, `packages/math-grammar`**, holds the grammar file and a copy of it as JSON, so the parser, the editor, the CLI and the API can each use it alone.
- **The parser** checks the text of each `lhs`, `rhs` and parameter before its own rules and reports text outside the grammar as an error, so the field is marked before anyone saves. It skips the sides the app writes itself (`appWritten`). A check takes about 24 µs.
- **The API** checks every math field in `create_scene` and `update_scene`, parameters and slider ranges included; a change of title alone checks nothing. It reads the same grammar: a generic interpreter for the JSON, 37 lines of Python in the spike, about 0.3 ms a string. CI fails when the JSON is out of date, as it does for the API clients.
- **Not in `MathText`**, the schema type, which also runs on every read, on `Scene.save()` and inside the legacy translator.
- **A refused save names the item, the field and the position.** The editor shows it there; today a refused save says only that it failed.
- **The editor makes one repair.** After a decimal, MathLive leaves typed parentheses plain: `2.5cos(2x)` gives `2.5\cos(2x)`. On each input the field fences matched plain parentheses and keeps the caret, in the handler that already rewrites non-ASCII text, and undo steps past the plain state as it does there. A paste gets the same repair, and whatever is still outside the grammar the parser marks.
- **Other app text comes inside**: the default key bindings that insert text outside the grammar are removed (`alt+5` inserts `\infty`; also `alt+o`, `alt+shift+v`, `alt+\`, and any others [test 2](#tests) finds), the virtual keyboard's keys with plain parentheses get fences, and the item defaults and seed scenes are edited by hand. `\ell` is in the table, and gets an `ell` shortcut and a keyboard key.
- **The legacy translator makes three migrations.** It turns a math3d-react scene into this app's form on every read. It fences the plain parentheses that remain, nearly all on the left side of a definition (`f(x)` becomes `f\left(x\right)`); it removes the spaces that change nothing, which are those beside an operator, bracket or comma, around a command, and at either end; and it writes a `*` after a command as `\cdot`.
- **Scenes saved by this app get the same three as a data migration**, as migration 0029 did for brackets, because the translator never runs for them.
- **The parser gets four fixes**, each for text in the grammar that it misreads today:
  - an unmatched plain bracket inside a group: `\sqrt{1)+(2}` reads as `sqrt(1)+(2)`, and becomes an error;
  - a fence with a brace on one side only: `\left(1+2\right\}` reads as `(1+2)`, and becomes an error;
  - `\lbrace`, `\rbrace` and `\vert` read as names, and are to read as `\{`, `\}` and `|` do;
  - a `cases` after a name is an explicit product, so `1/x\begin{cases}…` is `(1/x)` times the cases where `1/x y` and `1/x^{2}\begin{cases}…` divide by the product. It is to multiply as any two things written side by side do.

### Tests

1. **MathLive keeps what the grammar accepts.** For each string in the grammar, MathLive's rewrite is in the grammar and parses the same. Run in Node over the legacy corpus, strings generated from the grammar, and mutations of both, on every PR and on a MathLive upgrade.
2. **The app writes inside the grammar.** Every item default, seed scene and virtual-keyboard key, in Vitest; and in Playwright, the text the app's own field holds after each inline shortcut and each key binding that inserts text.
3. **Typing ends inside the grammar.** Playwright tests on the app's own field, beside those in `mathfield.test.ts`: a fixed set of key sequences, every state of which is in the grammar if it evaluates; and for the repair, the caret, undo and redo, and a paste.
4. **The migrations keep the meaning.** Every corpus string they change parses the same before and after.
5. **The Python interpreter agrees with Peggy** on fixtures CI generates.
6. **A report from production** when a field that has lost focus holds text outside the grammar.

Where the grammar above stands, with MathLive 0.111.4:[^results]

- **Legacy corpus:** all but 111 of 316,703 translated strings are in the grammar after the migrations, and no migration changes how any string parses. For every string inside, the rewrite is in the grammar and parses the same.
- **Generated and mutated:** 700,000 more strings in the grammar. The rewrite of each is in the grammar and parses the same. A larger run on an earlier draft found the `cases` reading among the parser's fixes above.
- **Typing:** in 549 key sequences, every final state outside the grammar is an error today but one: a prime after a prime or a script, `"`, a non-ASCII character, a lone `*`. The one is `a~b`, which the parser reads as a product.

### Rolling it out

1. The grammar package and tests 1 to 4. In the editor: the repair, the key bindings, the keyboard's keys and `\ell`. The defaults and the seeds. The translator's two migrations, and the data migration. The parser's four fixes.
2. The parser reports text outside the grammar, and test 6 reports what it finds in production.
3. The API refuses text outside the grammar and reports each refusal to Sentry, with test 5. The editor shows a refusal on its field.

### Changing the grammar later

- **Nothing stores a grammar version yet.** A missing version means 1. The first change that makes stored text invalid adds a version to the request body and to drafts, because old text can still arrive from an open tab, a draft or a file given to the CLI.
- **For legacy scenes a change to the grammar is a change to the translator.** Scenes saved by this app get a data migration, checked against the grammar on both sides.

## Consequences

- **A save can be refused.** The parser has marked the field by then, so in the editor the refusal is never the first notice. From the editor it means a paste, or a MathLive behaviour the tests have not met; each refusal is reported, so the tests can be taught it.
- **Whoever writes LaTeX outside the editor writes this dialect.** `\sin(x)`, `f(x)=x^2` and `a + b` are refused; `\sin\left(x\right)`, `f\left(x\right)=x^2` and `a+b` are stored. The refusal gives the position. A client may tidy its own input before posting; the API does not.
- **This is the validation of posted math that ADR-0013 names** as one condition for opening the CLI beyond staff accounts.
- **111 legacy strings stay outside the grammar**, 63 of which the parser reads today. Their fields will show an error, and such a scene saves only once they are changed. They are quoted strings (`"C4"`), commands outside the table (`\hbar`, `\nabla`), primes, a space between a number and a letter, and a few others. Each kind would need its own rule to admit.
- **The grammar is stricter than the parser is today.** `\hat e` without braces, `\sqrt[3]{x}`, `{a+b}^2`, `\hbar` (as the name `hbar`) and any space around an operator are read today and are outside the grammar.
- **A command is in the table or it is refused.** A new shortcut whose command is missing fails test 2.
- **Other writers are not checked:** the legacy translator (the 111 strings, and whatever the old site saves from now on), Django admin, and data migrations. Seed scenes are covered by test 2.
- **Peggy's messages are not fit to show a user**, so the parser words its own from the position. Its generated parser overflows the stack near 2,000 nested fences, so the depth limit is checked before parsing.
- **The tests are evidence, not proof**, and they cover the MathLive version they ran on. A typing bug that leaves valid text with the wrong meaning passes all of them.
- **The grammar gives the parser a tree to read.** Replacing the parser's text rules with one function from that tree to mathjs text would remove their ordering and make two spellings of one tree mean the same by construction. It is not decided here.

## Alternatives considered

- **A wider grammar that needs no migration**: plain parentheses may pair, and a space may follow a comma. It passes the same tests on the corpus and on generated strings, and needs no editor repair. It keeps two spellings of a parenthesis for good, and it needs a rule of its own for a parenthesis after a function name, where MathLive drops a nested `(`. It is the fallback if the strict grammar proves a problem in use.
- **A list of checks with no grammar.** Each rule above could be a regex. A list has no definition of what is accepted, so nothing can be generated from it, tested for closure, or migrated.
- **Accept any command, and leave unknown ones to fail as math.** The parser reads an unknown `\foo` as the name `foo`, so they do not fail.
- **A hand-written Python copy of the grammar.** Two definitions to keep in step, where the interpreter reads one.
- **Store only what evaluates.** Typing passes through text that does not evaluate, so the draft kept across sign-in has to hold it, and users save a broken scene to send with a bug report.
- **Store whatever arrives, and mark text outside the grammar as an error.** Saves never fail, and the editor is protected as well. But the exceptions are then open-ended, and a later migration has no definition of the text it must read; refusing keeps them to legacy strings.
- **A report-only stage before refusing**, in which a save outside the grammar is stored and reported. It would store the text the grammar exists to keep out, and until math3d.org moves to this app too few scenes are saved for it to report much.
- **MathJSON as the stored format.** MathLive 0.111 no longer reads or writes it; loading it goes through LaTeX text, so the bracket problem remains; `xy` becomes a product; and `(1+2` keeps only an error.
- **Run the JavaScript parser inside Django.** It works (quickjs-ng gave Node's answers on 1,092 strings), but a check of form does not need it.
- **Our own expression parser in place of mathjs's.** The grammar is ours; operator precedence stays mathjs's, pinned by its version. Nothing found so far needs more.

[^results]: Stored strings: 227,796 inside as they are, 88,796 more after the migrations. Of the 132,624 strings MathLive wrote, 132,222 are inside as they are, 346 after fencing, 56 outside. Generated: 72,686 strings from one seed. Mutated: 631,218. While braces could still be a factor, 301,780 generated and 1,563,271 mutated strings gave the same result but for two readings: the `cases` one, and `{\placeholder{}}`. Typing: 4,219 states, of which 53 are outside, most of them `0.5\sin(` before its closing parenthesis. In Chromium, in the app's own field, the repair kept the caret in seven sequences, and undo and redo stepped past the plain state in two. The Python interpreter agreed with Peggy on 157,218 strings. The rewrite was measured by calling MathLive's LaTeX parser in Node, which MathLive does not export; the test in CI uses `setValue` and `getValue("latex-unstyled")` on a field in a DOM shim, which gave the same text on the 24 strings compared. Parses were not compared for the 359 corpus strings over 3,000 characters.
