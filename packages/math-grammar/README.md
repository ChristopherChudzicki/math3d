# math-grammar

The grammar for stored math: which LaTeX text an expression may be. [ADR-0014](../../docs/adr/0014-grammar-for-stored-math.md) has the reasons for each rule.

```ts
import { checkGrammar } from "@math3d/math-grammar";

checkGrammar("\\sin\\left(x\\right)+1"); // { ok: true }
checkGrammar("1+"); // { ok: true }: form, not meaning
checkGrammar("\\sin(x)"); // { ok: false, reason: "grammar", offset: 4 }
```

`offset` is where reading stopped: the start of the command or character that holds the furthest place, outside a lookahead, where a literal, a character class or a `!` of the grammar failed. Text that ends too soon is reported at its length, or at the start of a literal it ends inside: `\frac{1}` at 8, `1+\begin{cas` at 2. Two limits sit outside the grammar, `MAX_LENGTH` characters and `MAX_DEPTH` nested groups; text past one has `reason` `"length"` (`offset` is `MAX_LENGTH`) or `"depth"` (`offset` is the token that opens one group too many). A character outside ASCII is refused before either limit and before any reading, with `reason` `"non-ascii"` and its own `offset`, so every other `offset` and the length limit are counted in ASCII text, where a reader in any language counts the same.

The app's math fields call `checkGrammar` to keep typing inside the grammar (`packages/app/src/ui/MathLive/grammarVeto.ts`). `GRAMMAR_WORDS` holds each run of letters the grammar spells out (`frac`, `sin`, `cases`), by which the app's Sentry counter tells the grammar's commands from other text. The parser's check and the API's are later changes (the ADR's rollout).

## The grammar file

`grammar.peggy` is the one definition, in [Peggy](https://peggyjs.org)'s notation with no code in it. `yarn workspace @math3d/math-grammar generate` writes what is derived from it, all committed:

| File                         | What it is                                                                                                                 |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/generated/grammar.json` | The grammar as data. `checkGrammar` reads it, and a reader in another language can; it holds twelve kinds of node, no more |
| `docs/adr/0014/*.svg`        | The ADR's railroad diagrams, drawn by [peggy-tracks](https://github.com/peggyjs/peggy-tracks)                              |

`scripts/generate.spec.ts` fails when one of these is stale, or when the ADR's copy of the grammar differs.

Peggy is a development dependency only. It reads the notation and checks the grammar (an undefined rule, left recursion), and the script refuses a grammar feature outside the twelve node kinds. At run time `furthestFailure` in `src/checkGrammar.ts` interprets `grammar.json`; the ADR's alternatives say why not a parser Peggy generates.

## Tests

- `src/examples.ts` lists text inside and outside the grammar, with a row for each alternative and character class. After a change to the grammar, add the case there.
- `src/peggy.spec.ts` builds Peggy's own parser for the grammar and holds `checkGrammar` to its answers, and to the offset as Peggy would give it, on the examples and 2,000 texts made by changing them a little.
- `src/mathlive.spec.ts` puts each accepted example through a MathLive field (in jsdom) and checks that what MathLive writes back is still in the grammar. It is the test to read when a MathLive upgrade turns this package red.
