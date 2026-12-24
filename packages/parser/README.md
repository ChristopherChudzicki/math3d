# parser

The parser turns what math3d stores for an expression into a node that [`@math3d/mathscope`](../mathscope/README.md) can evaluate. The text is LaTeX-style, as MathLive writes it. [mathjs](https://mathjs.org) does the parsing and the arithmetic.

```ts
import { latexParser } from "@math3d/parser";

const node = latexParser.parse("\\frac{a}{2}+1");
node.dependencies; // Set { "divide", "a" }
node.evaluate(new Map([["a", 4]])); // 3
```

`divide` is a dependency like any other name. It is a function of `@math3d/custom-mathjs`, whose names the app passes to mathscope as `builtins`, so it never counts as undefined.

## The stored shapes

`parse` takes a string or one of four objects:

| Shape               | Example                                                        | What it is                                                                                                                                       |
| ------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `expr`, or a string | `{ type: "expr", expr: "a+1" }`                                | A value. It defines nothing.                                                                                                                     |
| `assignment`        | `{ type: "assignment", lhs: "f\\left(x\\right)", rhs: "x^2" }` | A definition: `lhs` is a name, or a name with parameters.                                                                                        |
| `function`          | `{ type: "function", params: ["x", "y"], rhs: "x+y" }`         | An _item function_: the function a surface, curve or vector field draws, colors it with, or bounds one surface parameter by. It defines no name. |
| `array`             | `{ type: "array", items: ["-5", "5"] }`                        | Several shapes other than `assignment`, evaluated as one expression, such as a slider's range.                                                   |

Each shape may also carry `validate`, a validator for the result such as "must be a 3D vector". It is not stored: the app attaches it from the item's config in `@math3d/mathitem-configs`.

## From text to a node

1. **The grammar check**: text a user wrote must be in [the grammar for stored math](../math-grammar/README.md). Text outside it is a `GrammarError` that says what is wrong and where (`Math can't have "^" here, after "x^2".`), or how to fix it: `[1,2,3]`, as a scene posted by a client may hold it, is two plain brackets, to be typed again as a pair. Within the grammar, a plain bracket and a `\left…\right` pair whose brackets aren't partners are errors too: the rules below turn braces into parentheses, and would read `\sqrt{4)+(2}` as `sqrt(4)+(2)`. Where a text rule rejects the text too, the rule's error is thrown, since it knows the cause: `f'` gets the prime's message, and text with characters outside ASCII gets one that names them all.
2. **Text rules** rewrite the string into mathjs syntax: `\frac{a}{b}` becomes `divide(a, b)`, and `x \le 1 \operatorname{and} y \ne 0` becomes `x <= 1 and y != 0`. The first, `decoratedNameRule`, turns each accented name into a name of its own (`\hat{e}_{r}` becomes `e$hat_r`) and rejects bold names, `\dot`, `\mathbb`, sums, integrals and the accents it doesn't read. The next, `subscriptRule`, joins each subscript to its name (`v_{\theta}` becomes `v_theta`). A subscript holds letters, digits, Greek letters, accented letters, upright words and a last nested subscript, or else one lone `+` or `-`; anything else in it errors. The next, `primeRule`, rejects a prime: `'`, `′`, `″`, `‴`, or MathLive's `^{\prime}` and `^{\doubleprime}`. The next, `casesRule`, lowers each `cases`, `dcases` or `rcases` environment to a nested `c ? v : …`, `NaN` where no piece matches, and rejects a malformed piece by name: an empty cell, a placeholder, an "otherwise" before the last piece, or an extra `&` (`Piece 2, condition: Fill this in.`). The next, `nullDelimiterRule`, rejects a null delimiter, `\left.` or `\right.`: it draws nothing, so the field can show a matched pair of brackets where one has no partner.
3. **mathjs parses** the string into a tree. If a lowered `cases` doesn't parse, each piece is parsed alone, so that the error names the one at fault.
4. **Checks**: the rules for [text a user wrote](#text-a-user-wrote), and the shape of an `assignment`'s sides, each side on its own. They run before the next step, whose derivative rule adds a definition of its own.
5. **Tree rules** rewrite the tree: `\frac{\partial f}{\partial x}` becomes a call to `diff`. A `cases` reaches the tree as a call, `$$cases(…)`, so that it multiplies as `\sqrt{2}` does; the last rule replaces the call with what it holds.
6. **Compiling** turns the tree into `evaluate(scope)`, which runs the shape's `validate` on the result and wraps a function result so that its errors name it.
7. **Conversion** reads the tree for the node's `name`, if it is a definition, and the names it reads (`dependencies`).

The text and tree rules are in `src/rules/`; the checks are in `src/MathJsParser.ts`.

## Text a user wrote

Text outside the grammar for stored math is an error. Within it, names come in three kinds:

- **A user's names**, such as `a` or `f(x)`: a user defines and reads them. An accent or a sign in a subscript is spelled out after a `$`: `\hat{e}_{r}` is `e$hat_r`, `\vec{v}` is `v$vec`, and `v_{+}` is `v_$plus`. The `$` checks below look only at how a name starts, so these pass.
- **`$` names**, such as `$x`: stand-ins the app gives a user to read. A color function's coordinate is `$x` when a surface parameter already takes `x`. A user types it as `\$x`, and can't define one.
- **`$$` names**, such as `$$x_min`: the app's own. An axis writes its bounds to scope as `$$x_min` and `$$x_max`, and the app's definitions of `x_min`, `x_max` and `rescale_x(t)` read them. The grammar has no bare `$`, so no user text reads or defines one.

A _value_ is an `expr` (on its own or as an item of an `array`), an item function's body, or an `assignment`'s right side. The parser checks that:

- **A value holds no definition.** `q = 0.5` as a value is an error, and so are `[x = 1, 2, 3]` and `f(t = 0)`. Only the `assignment` shape defines a name, so no other shape defines one as a side effect, and an `array` holds no `assignment`.
- **An `assignment`'s left side starts neither its name nor a parameter with `$`.**

An item function's parameters aren't checked for `$`: the parser can't tell a surface's own parameters from the stand-ins the app put in its color function. The editor's parameter fields drop a typed `$` instead.

`appWritten` marks the sides that skip these checks and the grammar's: the ones the app wrote, and an item function's left side, though its parameters still get the grammar's. It is never stored:

```ts
// An axis's minimum: the app wrote the name, a user wrote the value.
{ type: "assignment", lhs: "$$x_{min}", rhs: "-5", appWritten: "lhs" }

// One of the app's definitions: it wrote both sides, and the right side may read a $$ name.
{ type: "assignment", lhs: "x_{min}", rhs: "$$x_{min}", appWritten: "all" }
```

Whoever wrote them, the sides of an `assignment` are checked for shape: the left is exactly a name or `name(parameters)`, and the right is exactly one expression. Otherwise text on one side could change what the other means once the two are joined.

Whoever wrote it, no name a definition makes (its name, its parameters, or an item function's parameters) may be a function in `@math3d/custom-mathjs`'s scope, such as `sin`, `sqrt` or `round`, other than those `src/reservedNames.ts` lists, which syntax reaches without the scope. Constants such as `e` and `pi` can be redefined.

## What the parser owns

- **Item functions have no name.** The parser builds each one under the fixed name `$$f` and returns a node with no `name`, so mathscope never puts it in scope and no other expression can read it.
- **Names in messages.** A message writes a name as its LaTeX label in `\(…\)`, for the editor to typeset: `Undefined symbol \(\hat{e}_{r}\)`, not `e$hat_r`. `latexLabel` gives the label, LaTeX that reads back as the name; the app passes `displayName` to mathscope for the errors mathscope makes. The app typesets a span only if `isTypesettable` accepts it.
- **Errors by part.** When an `assignment` fails to parse, the error says which side is wrong (`DetailedAssignmentError`). When an item of an array fails, the error is an `AggregateError` with one entry per item.

## Who answers what

| Question                                                                 | Answered by                                                                                                                |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Is this text valid?                                                      | parser: `parse` throws                                                                                                     |
| Which names does the expression read? Does it define one?                | parser: the node's `dependencies` and `name`                                                                               |
| Is every name it reads defined?                                          | mathscope                                                                                                                  |
| Is a name defined twice? Do definitions depend on each other?            | mathscope                                                                                                                  |
| In what order are expressions evaluated? What does a change re-evaluate? | mathscope                                                                                                                  |
| What is the result?                                                      | parser: the node's `evaluate`                                                                                              |
| Is the result the right kind?                                            | the item's config in `@math3d/mathitem-configs`: the app attaches its validator as `validate`, and `evaluate` runs it      |
| Which item of an array is missing a name?                                | parser: the node's `unmetError`, which mathscope calls, so an undefined name in a slider's maximum marks the maximum alone |
| May a user define or read this name?                                     | parser, and the editor for an item function's parameter names: see [Text a user wrote](#text-a-user-wrote)                 |
| Which names are built in?                                                | `@math3d/custom-mathjs`: the app passes the names of its functions to mathscope as `builtins`                              |

mathscope works with any parser that returns its kind of node. Of the two packages, only this one knows about LaTeX or mathjs.
