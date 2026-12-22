import {
  parse,
  SyntaxError as GrammarSyntaxError,
  // eslint-disable-next-line import/extensions -- lint resolves this to the .d.ts beside it
} from "./generated/grammarParser.js";

const MAX_LENGTH = 50_000;
const MAX_DEPTH = 100;

type GrammarCheck =
  | { ok: true }
  | {
      ok: false;
      /** `grammar` is text the grammar has no reading for; the others are the two limits. */
      reason: "grammar" | "length" | "depth";
      /**
       * Where reading stopped: the start of a command or character, or the
       * text's length when the text ends too soon. `MAX_LENGTH` for `length`.
       */
      offset: number;
    };

// `[^]` and not `.`, so a newline is a token too.
const TOKEN = /\\[a-zA-Z]+|\\[^]|[^]/g;
const OPENS = new Set(["{", "\\left", "\\begin"]);
const CLOSES = new Set(["}", "\\right", "\\end"]);

/**
 * The index at which `text` nests deeper than `MAX_DEPTH` groups, if it does.
 * The braces of an environment's name and column list count too: over the
 * parser's own nesting, never under it.
 */
const tooDeepAt = (text: string): number | undefined => {
  let depth = 0;
  // eslint-disable-next-line no-restricted-syntax
  for (const match of text.matchAll(TOKEN)) {
    if (OPENS.has(match[0])) {
      depth += 1;
      if (depth > MAX_DEPTH) return match.index;
    } else if (CLOSES.has(match[0])) {
      // A stray closer must not buy extra depth later.
      depth = Math.max(0, depth - 1);
    }
  }
  return undefined;
};

/** The start and end of the command or character that holds index `at`, or `[at, at]` at the end. */
const tokenAt = (text: string, at: number): [number, number] => {
  // eslint-disable-next-line no-restricted-syntax
  for (const match of text.matchAll(TOKEN)) {
    const end = match.index + match[0].length;
    if (end > at) return [match.index, end];
  }
  return [at, at];
};

/** The token at which the generated parser stops reading `text`, if it does. */
const stop = (text: string): [number, number] | undefined => {
  try {
    parse(text);
    return undefined;
  } catch (err) {
    if (!(err instanceof GrammarSyntaxError)) throw err;
    // Peggy stops inside an unknown command's name, after its backslash.
    return tokenAt(text, err.location.start.offset);
  }
};

/**
 * Whether `text` is in the grammar for stored math (`grammar.peggy`,
 * ADR-0014) and within its two limits. It says nothing about whether the
 * text evaluates: `1+` is in the grammar.
 */
const checkGrammar = (text: string): GrammarCheck => {
  if (text.length > MAX_LENGTH) {
    return { ok: false, reason: "length", offset: MAX_LENGTH };
  }
  // The generated parser overflows the stack on deep nesting, so depth is checked first.
  const deepAt = tooDeepAt(text);
  if (deepAt !== undefined) {
    return { ok: false, reason: "depth", offset: deepAt };
  }
  const stopped = stop(text);
  if (!stopped) return { ok: true };
  let [offset, end] = stopped;
  // When a `!` fails, Peggy reports a token before the refused one: a `}` of
  // `\operatorname{abs}(x)`. Step on while the text up to and including the
  // token reads.
  while (end < text.length) {
    const through = stop(text.slice(0, end));
    if (through && through[0] < end) break;
    [offset, end] = tokenAt(text, end);
  }
  return { ok: false, reason: "grammar", offset };
};

export { checkGrammar, MAX_DEPTH, MAX_LENGTH };
export type { GrammarCheck };
