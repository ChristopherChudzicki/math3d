import { checkGrammar, ruleNamed } from "../checkGrammar.ts";
import type { Node } from "../checkGrammar.ts";

/** After this many rules a text is ended as soon as the grammar lets it. */
const MAX_RULES = 30;

/**
 * How often a choice falls on a rule, against 1 for any other. A test of what
 * a text means needs texts that parse, and a plain bracket is an error to the
 * parser.
 */
const WEIGHTS: Record<string, number> = {
  Char: 12,
  Fence: 3,
  Frac: 2,
  Cases: 2,
  Opener: 0.02,
  Closer: 0.02,
};

/** Written after one item in three, with another item: elsewhere few parse. */
const OPERATORS = ["+", "-", "/", "<", "\\cdot", "\\ge"];

/** Written for four fences in five: of two brackets drawn apart, few pair. */
const PAIRS = [
  ["(", ")"],
  ["[", "]"],
  ["|", "|"],
  ["\\{", "\\}"],
  ["\\lbrack", "\\rbrack"],
  ["\\lbrace", "\\rbrace"],
];

const weightOf = (node: Node): number => {
  switch (node.type) {
    case "rule_ref":
      return WEIGHTS[node.name] ?? 1;
    case "sequence":
      return weightOf(node.elements[0]);
    case "group":
      return weightOf(node.expression);
    default:
      return 1;
  }
};

/** `before` and `after` side by side: only before a letter does a command need a space. */
const join = (before: string, after: string): string =>
  /\\[a-zA-Z]+$/.test(before) && /^[a-zA-Z]/.test(after)
    ? `${before} ${after}`
    : before + after;

/** The characters a class holds. */
const charsOf = (parts: (string | [string, string])[]): string[] =>
  parts.flatMap((part) => {
    const [first, last] = (typeof part === "string" ? [part, part] : part).map(
      (c) => c.charCodeAt(0),
    );
    return Array.from({ length: last - first + 1 }, (_, i) =>
      String.fromCharCode(first + i),
    );
  });

/**
 * `count` different texts in the grammar, each written by a random walk
 * through it. A `seed` gives the same texts every time.
 */
const generateTexts = (count: number, seed: number): string[] => {
  let state = seed;
  /** A repeatable pseudo-random number from 0 up to 1. */
  const random = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const pick = <T>(from: T[]): T => from[Math.floor(random() * from.length)];
  const pickWeighted = (nodes: Node[]): Node => {
    let left = random() * nodes.reduce((sum, node) => sum + weightOf(node), 0);
    return (
      nodes.find((node) => {
        left -= weightOf(node);
        return left < 0;
      }) ?? nodes[0]
    );
  };
  let rules = 0;
  /** Whether to write `node`, which the grammar lets a text leave out. */
  const takes = (node: Node, chance: number) =>
    rules <= MAX_RULES && random() < chance * Math.min(1, weightOf(node));
  const write = (node: Node): string => {
    switch (node.type) {
      case "rule_ref":
        rules += 1;
        if (node.name === "Fence" && random() < 0.8) {
          const [open, close] = pick(PAIRS);
          const expr: Node = { type: "rule_ref", name: "Expr" };
          // Outside a list and a call a comma doesn't parse.
          const isList = /\[|lbrack/.test(open) && random() < 0.7;
          const inside = isList ? `${write(expr)},${write(expr)}` : write(expr);
          return `${join(`\\left${open}`, inside)}\\right${close}`;
        }
        return (
          write(ruleNamed(node.name)) +
          (node.name === "Item" && takes(node, 1 / 3)
            ? join(pick(OPERATORS), write(node))
            : "")
        );
      case "group":
        return write(node.expression);
      case "literal":
        return node.value;
      case "class":
        return pick(charsOf(node.parts));
      case "sequence":
        return node.elements.map(write).join("");
      case "choice":
        // Where a rule can nest, its last choice doesn't, so this ends.
        return write(
          rules > MAX_RULES
            ? node.alternatives[node.alternatives.length - 1]
            : pickWeighted(node.alternatives),
        );
      case "optional":
        return takes(node.expression, 0.2) ? write(node.expression) : "";
      case "zero_or_more":
      case "one_or_more": {
        let text = node.type === "one_or_more" ? write(node.expression) : "";
        // Seldom none at all: an empty group doesn't parse.
        while (takes(node.expression, text ? 0.6 : 0.9)) {
          text += write(node.expression);
        }
        return text;
      }
      default:
        // A lookahead writes nothing: a text it refuses is dropped below.
        return "";
    }
  };
  const texts = new Set<string>();
  while (texts.size < count) {
    rules = 0;
    const text = write({ type: "rule_ref", name: "Expr" });
    if (checkGrammar(text).ok) texts.add(text);
  }
  return [...texts];
};

export default generateTexts;
