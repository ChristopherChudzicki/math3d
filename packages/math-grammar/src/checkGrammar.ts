import {
  parse,
  SyntaxError as GrammarSyntaxError,
} from "./generated/grammarParser";

const MAX_LENGTH = 50_000;
const MAX_DEPTH = 100;

type GrammarCheck =
  | { ok: true }
  | {
      ok: false;
      /** `grammar` is text the grammar has no reading for; the others are the two limits. */
      reason: "grammar" | "length" | "depth";
      /** Where reading stopped: the index of a character or of a command's backslash. */
      offset: number;
    };

const TOKEN = /\\[a-zA-Z]+|\\[^]|[^]/g;
const OPENS = new Set(["{", "\\left", "\\begin"]);
const CLOSES = new Set(["}", "\\right", "\\end"]);

/**
 * The index at which `text` nests deeper than `MAX_DEPTH` groups, if it does.
 * An environment counts one level deeper while the braces of its name or
 * column list are open, so the count is never below what the parser nests.
 */
const tooDeepAt = (text: string): number | undefined => {
  let depth = 0;
  // eslint-disable-next-line no-restricted-syntax
  for (const match of text.matchAll(TOKEN)) {
    if (OPENS.has(match[0])) {
      depth += 1;
      if (depth > MAX_DEPTH) return match.index;
    } else if (CLOSES.has(match[0])) {
      depth = Math.max(0, depth - 1);
    }
  }
  return undefined;
};

/** The start and end of the command or character that holds index `at`. */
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
  // The generated parser recurses once per group, so depth is bounded first.
  const deepAt = tooDeepAt(text);
  if (deepAt !== undefined) {
    return { ok: false, reason: "depth", offset: deepAt };
  }
  const stopped = stop(text);
  if (!stopped) return { ok: true };
  let [offset, end] = stopped;
  // When a `!` fails, Peggy reports a token before the refused one (a `}` of
  // `\operatorname{abs}(`). While the text reads through the token, the
  // refused one is further on.
  while (end < text.length) {
    const through = stop(text.slice(0, end));
    if (through && through[0] < end) break;
    [offset, end] = tokenAt(text, end);
  }
  return { ok: false, reason: "grammar", offset };
};

export { checkGrammar, MAX_DEPTH, MAX_LENGTH };
export type { GrammarCheck };
