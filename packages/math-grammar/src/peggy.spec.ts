import { readFileSync } from "node:fs";
import peggy from "peggy";
import { expect, test } from "vitest";
import { checkGrammar } from "./checkGrammar.ts";
import type { GrammarCheck } from "./checkGrammar.ts";
import { ACCEPTED, REFUSED } from "./examples.ts";

// Peggy's own parser for the grammar. Peggy builds it with `eval`, which a
// spec may use and the app may not.
const { parse } = peggy.generate(
  readFileSync(new URL("../grammar.peggy", import.meta.url), "utf8"),
);

const TOKEN = /\\[a-zA-Z]+|\\[^]|[^]/g;

/** The start and end of the command or character that holds index `at`. */
const tokenAt = (text: string, at: number): [number, number] => {
  const token = [...text.matchAll(TOKEN)].find(
    (match) => match.index + match[0].length > at,
  );
  return token ? [token.index, token.index + token[0].length] : [at, at];
};

/** The token at which Peggy's parser stops reading `text`, if it does. */
const peggyStop = (text: string): [number, number] | undefined => {
  try {
    parse(text);
    return undefined;
  } catch (err) {
    const { location } = err as { location?: { start: { offset: number } } };
    if (!location) throw err;
    return tokenAt(text, location.start.offset);
  }
};

/**
 * `checkGrammar`'s answer, from Peggy's parser. Peggy reports the furthest
 * place a literal or a class failed and leaves out a failed `!`, so the text
 * may read through the token it names: step on to the first it does not.
 */
const byPeggy = (text: string): GrammarCheck => {
  const stopped = peggyStop(text);
  if (!stopped) return { ok: true };
  let [offset, end] = stopped;
  while (end < text.length) {
    const through = peggyStop(text.slice(0, end));
    if (through && through[0] < end) break;
    [offset, end] = tokenAt(text, end);
  }
  return { ok: false, reason: "grammar", offset };
};

const PIECES = [
  ...Array.from("()[]{}^_ *.x1'+,&|!\\"),
  ...String.raw`\left \right \{ \} \pi \sin \frac \sqrt \text{ \operatorname{`
    .concat(
      String.raw` \mathrm{ \begin{cases} \end{cases} \\ \lbrack \rbrack \vert`,
      String.raw` \placeholder{} \hat \ln \lnot \ge \geq \cdot \times \% \foo`,
    )
    .split(" "),
  String.raw`\ `,
  // What a `!` of the grammar refuses.
  String.raw`\sin(`,
  String.raw`\operatorname{abs}(`,
  String.raw`\\[`,
  String.raw`\text{a}`,
  "  ",
];

const EXAMPLES = [...Object.values(ACCEPTED), ...Object.values(REFUSED)].flat();

/** `count` texts: the examples, and examples with one to three small changes. */
const mutations = (count: number): string[] => {
  let seed = 1;
  /** A repeatable pseudo-random whole number below `n`. */
  const below = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const mutate = (text: string): string => {
    const tokens = text.match(TOKEN) ?? [];
    const at = below(tokens.length + 1);
    const piece = PIECES[below(PIECES.length)];
    const [before, after] = [tokens.slice(0, at), tokens.slice(at)];
    switch (below(5)) {
      case 0:
        return [...before, piece, ...after].join("");
      case 1:
        return [...before, ...after.slice(1)].join("");
      case 2:
        return [...before, piece, ...after.slice(1)].join("");
      case 3:
        return before.join("");
      default: {
        const cut = below(text.length + 1);
        return text.slice(0, cut) + text.slice(cut + 1);
      }
    }
  };
  const texts = new Set(EXAMPLES);
  for (let i = 0; texts.size < count; i += 1) {
    const changes = Array.from({ length: 1 + below(3) });
    texts.add(changes.reduce<string>(mutate, EXAMPLES[i % EXAMPLES.length]));
  }
  return [...texts];
};

// 2,000: Peggy's thrown errors make a refused text slow. After a change to
// `furthestFailure`, run it by hand with more.
test("checkGrammar and Peggy's parser agree on 2,000 texts near the examples", () => {
  const differing = mutations(2_000)
    .map((text) => ({
      text,
      checkGrammar: checkGrammar(text),
      peggy: byPeggy(text),
    }))
    .filter(
      (row) => JSON.stringify(row.checkGrammar) !== JSON.stringify(row.peggy),
    );
  expect(differing.slice(0, 5)).toEqual([]);
});
