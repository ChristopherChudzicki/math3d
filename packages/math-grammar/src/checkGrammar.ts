import grammar from "./generated/grammar.json" with { type: "json" };

/** A node of `grammar.json`: Peggy's syntax tree for `grammar.peggy`. */
type Node =
  | { type: "rule_ref"; name: string }
  | { type: "literal"; value: string }
  | { type: "class"; parts: (string | [string, string])[] }
  | { type: "sequence"; elements: Node[] }
  | { type: "choice"; alternatives: Node[] }
  | {
      type:
        | "group"
        | "optional"
        | "zero_or_more"
        | "one_or_more"
        | "simple_and"
        | "simple_not";
      expression: Node;
    };

const { rules } = grammar as unknown as {
  rules: { name: string; expression: Node }[];
};
const RULES = new Map(rules.map(({ name, expression }) => [name, expression]));

/** What the grammar's rule `name` reads. */
const ruleNamed = (name: string): Node => {
  const rule = RULES.get(name);
  if (!rule) throw new Error(`The grammar has no rule ${name}.`);
  return rule;
};

const literalsOf = (node: Node): string[] => {
  if (node.type === "literal") return [node.value];
  if (node.type === "sequence") return node.elements.flatMap(literalsOf);
  if (node.type === "choice") return node.alternatives.flatMap(literalsOf);
  return "expression" in node ? literalsOf(node.expression) : [];
};

/**
 * The names of the grammar's commands, without the backslash (`frac`, `sin`),
 * and of its environments (`cases`).
 */
const GRAMMAR_WORDS: ReadonlySet<string> = new Set(
  rules
    .flatMap(({ expression }) => literalsOf(expression))
    .flatMap((literal) => literal.match(/[a-zA-Z]+/g) ?? []),
);

// eslint-disable-next-line no-control-regex
const NON_ASCII = /[^\x00-\x7F]/;
const MAX_LENGTH = 50_000;
const MAX_DEPTH = 40;

type GrammarCheck =
  | { ok: true }
  | {
      ok: false;
      /**
       * `grammar` is text the grammar has no reading for, `non-ascii` a
       * character outside ASCII; the others are the two limits.
       */
      reason: "grammar" | "non-ascii" | "length" | "depth";
      /**
       * Where reading stopped: the start of a command or character, or the
       * text's length when the text reads to its end and more is wanted.
       * The first such character for `non-ascii`; `MAX_LENGTH` for `length`.
       */
      offset: number;
    };

/** A command, an escaped character or a character: `[^]` takes a newline too. */
const TOKEN = /\\[a-zA-Z]+|\\[^]|[^]/g;
const OPENS = new Set(["{", "\\left", "\\begin"]);
const CLOSES = new Set(["}", "\\right", "\\end"]);

/**
 * The index at which `text` nests deeper than `MAX_DEPTH` groups, if it does.
 * The braces of an environment's name count too: over the reader's own
 * nesting, never under it.
 */
const tooDeepAt = (text: string): number | undefined => {
  let depth = 0;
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

/** The start of the command or character that holds index `at`; `at` itself at the end. */
const tokenStart = (text: string, at: number): number => {
  for (const match of text.matchAll(TOKEN)) {
    if (match.index + match[0].length > at) return match.index;
  }
  return at;
};

/**
 * Reads `text` by the grammar, as a PEG: an ordered choice takes its first
 * alternative that reads, and a repetition takes all it can. Returns
 * `undefined` when all of `text` reads, else the furthest index at which a
 * literal, a class or a `!` failed outside a lookahead.
 */
const furthestFailure = (text: string): number | undefined => {
  let furthest = 0;
  let lookaheads = 0;
  const fail = (at: number): -1 => {
    if (lookaheads === 0 && at > furthest) furthest = at;
    return -1;
  };
  /** The index after `node`, read from `at`, or -1 when it does not read there. */
  const read = (node: Node, at: number): number => {
    switch (node.type) {
      case "rule_ref":
        return read(ruleNamed(node.name), at);
      case "group":
        return read(node.expression, at);
      case "literal":
        return text.startsWith(node.value, at)
          ? at + node.value.length
          : fail(at);
      case "class": {
        const char = text[at];
        const has =
          char !== undefined &&
          node.parts.some((part) =>
            typeof part === "string"
              ? part === char
              : part[0] <= char && char <= part[1],
          );
        return has ? at + 1 : fail(at);
      }
      case "sequence": {
        let end = at;
        for (let i = 0; i < node.elements.length && end >= 0; i += 1) {
          end = read(node.elements[i], end);
        }
        return end;
      }
      case "choice": {
        let end = -1;
        for (let i = 0; i < node.alternatives.length && end < 0; i += 1) {
          end = read(node.alternatives[i], at);
        }
        return end;
      }
      case "optional": {
        const end = read(node.expression, at);
        return end < 0 ? at : end;
      }
      case "zero_or_more":
      case "one_or_more": {
        let end = node.type === "one_or_more" ? -1 : at;
        for (
          let next = read(node.expression, at);
          next >= 0;
          next = read(node.expression, next)
        ) {
          end = next;
        }
        return end;
      }
      case "simple_and":
      case "simple_not": {
        lookaheads += 1;
        const reads = read(node.expression, at) >= 0;
        lookaheads -= 1;
        if (node.type === "simple_and") return reads ? at : -1;
        return reads ? fail(at) : at;
      }
      default:
        throw new Error(`Unknown grammar node: ${JSON.stringify(node)}`);
    }
  };
  return read(rules[0].expression, 0) === text.length ? undefined : furthest;
};

/**
 * Whether `text` is in the grammar for stored math (`grammar.peggy`,
 * ADR-0014) and within its two limits. It says nothing about whether the
 * text evaluates: `1+` is in the grammar.
 */
const checkGrammar = (text: string): GrammarCheck => {
  // Before the limits and the reading: in ASCII text a length and an offset
  // are the same numbers in every language, whatever unit its strings count.
  const nonAscii = text.search(NON_ASCII);
  if (nonAscii >= 0)
    return { ok: false, reason: "non-ascii", offset: nonAscii };
  if (text.length > MAX_LENGTH) {
    return { ok: false, reason: "length", offset: MAX_LENGTH };
  }
  // Reading recurses once per nested group, so depth is checked first.
  const deepAt = tooDeepAt(text);
  if (deepAt !== undefined) {
    return { ok: false, reason: "depth", offset: deepAt };
  }
  const furthest = furthestFailure(text);
  if (furthest === undefined) return { ok: true };
  return { ok: false, reason: "grammar", offset: tokenStart(text, furthest) };
};

export { checkGrammar, GRAMMAR_WORDS, MAX_DEPTH, MAX_LENGTH, ruleNamed, TOKEN };
export type { GrammarCheck, Node };
