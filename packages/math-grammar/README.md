# math-grammar

The grammar for stored math: which LaTeX text an expression may be. [ADR-0014](../../docs/adr/0014-grammar-for-stored-math.md) has the reasons for each rule.

```ts
import { checkGrammar } from "@math3d/math-grammar";

checkGrammar("\\sin\\left(x\\right)+1"); // { ok: true }
checkGrammar("1+"); // { ok: true }: form, not meaning
checkGrammar("\\sin(x)"); // { ok: false, reason: "grammar", offset: 4 }
```

`offset` is where reading stopped: the start of the command or character at the furthest place reading failed, or the text's length when the text ends too soon. Two limits sit outside the grammar, `MAX_LENGTH` characters and `MAX_DEPTH` nested groups; text past one has `reason` `"length"` (`offset` is `MAX_LENGTH`) or `"depth"` (`offset` is the token that opens one group too many).

Nothing calls `checkGrammar` yet: the parser's check, the editor's repair and the API's check are later changes (the ADR's rollout).

## The grammar file

`grammar.peggy` is the one definition, in [Peggy](https://peggyjs.org)'s notation with no code in it. `yarn workspace @math3d/math-grammar generate` writes what is derived from it, all committed:

| File                             | What it is                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `src/generated/grammarParser.js` | The parser `checkGrammar` runs                                                                                                        |
| `src/generated/grammar.json`     | The grammar as data, for a reader that is not JavaScript; the script refuses a grammar feature outside the twelve node kinds it lists |
| `docs/adr/0014/*.svg`            | The ADR's railroad diagrams, drawn by [peggy-tracks](https://github.com/peggyjs/peggy-tracks)                                         |

`scripts/generate.spec.ts` fails when one of these is stale, or when the ADR's copy of the grammar differs. The generated parser's header names Peggy's version, so a Peggy upgrade needs a `generate` run too.

## Tests

- `src/examples.ts` lists text inside and outside the grammar, with a row for each alternative and character class. After a change to the grammar, add the case there.
- `src/mathlive.spec.ts` puts each accepted example through a MathLive field (in jsdom) and checks that what MathLive writes back is still in the grammar. It is the test to read when a MathLive upgrade turns this package red.
