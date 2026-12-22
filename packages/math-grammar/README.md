# math-grammar

The grammar for stored math: which LaTeX text an expression may be. [ADR-0014](../../docs/adr/0014-grammar-for-stored-math.md) has the reasons for each rule.

```ts
import { checkGrammar } from "@math3d/math-grammar";

checkGrammar("\\sin\\left(x\\right)+1"); // { ok: true }
checkGrammar("1+"); // { ok: true }: form, not meaning
checkGrammar("\\sin(x)"); // { ok: false, reason: "grammar", offset: 4 }
```

`offset` is where reading stopped: the index of a character, or of the backslash of the command it stopped in. Two limits sit outside the grammar, `MAX_LENGTH` characters and `MAX_DEPTH` nested groups; text past one has `reason` `"length"` or `"depth"`.

## The grammar file

`grammar.peggy` is the one definition, in [Peggy](https://peggyjs.org)'s notation with no code in it. Three things are generated from it and committed:

| File                             | What it is                                                                                    | Rewrite it with                                |
| -------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `src/generated/grammarParser.js` | The parser `checkGrammar` runs                                                                | `yarn workspace @math3d/math-grammar generate` |
| `src/generated/grammar.json`     | The grammar as data, for a reader that is not JavaScript                                      | the same                                       |
| `docs/adr/0014/*.svg`            | The ADR's railroad diagrams, drawn by [peggy-tracks](https://github.com/peggyjs/peggy-tracks) | `yarn workspace @math3d/math-grammar diagrams` |

`scripts/generate.spec.ts` fails when one of these is stale (the three above and the parser's `grammarParser.d.ts`), or when the ADR's copy of the grammar differs. After a change to the grammar, add the case to `src/examples.ts`.
