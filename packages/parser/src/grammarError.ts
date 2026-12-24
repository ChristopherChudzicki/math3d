import {
  checkGrammar,
  MAX_DEPTH,
  MAX_LENGTH,
  TOKEN,
} from "@math3d/math-grammar";
import type { GrammarCheck } from "@math3d/math-grammar";
import { TextRuleError } from "./interfaces";

/** Thrown for text outside the grammar for stored math (ADR-0014). */
class GrammarError extends TextRuleError {}

type Refusal = Extract<GrammarCheck, { ok: false }>;

/** Each bracket or bar as a field shows it. */
const BRACKETS: Record<string, string> = {
  "(": "(",
  "[": "[",
  "\\{": "{",
  "\\lbrack": "[",
  "\\lbrace": "{",
  ")": ")",
  "]": "]",
  "\\}": "}",
  "\\rbrack": "]",
  "\\rbrace": "}",
  "|": "|",
  "\\vert": "|",
};

/** After one of these, a bracket stands where an argument belongs: `\sqrt(x)`, `x^(2)`. */
const TAKES_ARGUMENT =
  /^(?:[_^]|\\(?:sqrt|frac|hat|vec|bar|tilde|left|right))$/;

/** Commands that are in the grammar, though `checkGrammar` refuses each alone. */
const STRUCTURE =
  /^\\(?:begin|end|left|right|text|operatorname|mathrm|placeholder)$/;

/** An environment outside the grammar, which has `cases`, `dcases` and `rcases`. */
const UNKNOWN_ENVIRONMENT = /^\\begin\{(?![dr]?cases\})([^{}]*)\}/;

/** Letters, digits and spaces are all these hold. */
const IN_WORD = /\\(?:text|operatorname|mathrm)\{[^{}]*$/;

/**
 * The last of `tokens`, and those before it that fit in about 12 characters.
 * It never starts at a `{`, which reads oddly without its command: `…{abc`.
 */
const tail = (tokens: string[]): string => {
  let from = tokens.length - 1;
  let { length } = tokens[from];
  while (
    from > 0 &&
    (tokens[from] === "{" || length + tokens[from - 1].length <= 12)
  ) {
    from -= 1;
    length += tokens[from].length;
  }
  return `${from > 0 ? "…" : ""}${tokens.slice(from).join("")}`;
};

/**
 * What to tell a user about one side of a pair stored as two plain brackets,
 * `f(x)` or `|x|`. The field draws it as it draws a `\left…\right` pair, so
 * the message says how to make it one.
 */
const unpairedMessage = (bracket: string, where: string): string => {
  if (bracket === "|") {
    return `The "|" ${where} isn't paired with another bar. Delete the bars and type them again.`;
  }
  const partner = "([{".includes(bracket) ? "a closing" : "an opening";
  return `The "${bracket}" ${where} isn't paired with ${partner} bracket. Delete the brackets and type them again.`;
};

/** What to tell a user about `text`, which `checkGrammar` refused. */
const grammarMessage = (text: string, { reason, offset }: Refusal): string => {
  if (reason === "length") {
    return `Math can't be longer than ${MAX_LENGTH.toLocaleString("en-US")} characters.`;
  }
  if (reason === "depth") {
    return `This has too many brackets, fractions or scripts inside one another. The limit is ${MAX_DEPTH}.`;
  }
  const before = text.slice(0, offset).match(TOKEN) ?? [];
  const last = before.at(-1) ?? "";
  const where = last ? `after "${tail(before)}"` : "at the start";
  const rest = text.slice(offset);
  const [token] = rest.match(TOKEN) ?? [];
  if (token === undefined) {
    return `This ends too soon: something is missing ${where}.`;
  }
  if (!IN_WORD.test(text.slice(0, offset))) {
    if (token in BRACKETS && !TAKES_ARGUMENT.test(last)) {
      return unpairedMessage(BRACKETS[token], where);
    }
    if (token === "[" && last === "\\sqrt") {
      return "Only square roots are supported. For another root, use a power, like x^(1/3).";
    }
    if (token === "\\times") {
      return `Math can't contain "×" (${where}). For a product, type *. For a cross product, type cross.`;
    }
    if (token === "*") {
      return `Delete the "*" ${where} and type it again.`;
    }
  }
  const [, environment] = rest.match(UNKNOWN_ENVIRONMENT) ?? [];
  if (environment) {
    // `pmatrix`, `bmatrix` and the like are how LaTeX writes a column vector.
    const instead = environment.includes("matrix")
      ? "For a vector, type it like [1,2,3]."
      : "For a piecewise function, type cases.";
    return `"${environment}" isn't supported (${where}). ${instead}`;
  }
  const alone = checkGrammar(token);
  // `\sqrt` alone stops after its name, for want of an argument.
  const isUnknown = !alone.ok && alone.offset === 0 && !STRUCTURE.test(token);
  if (isUnknown && /^\\[a-zA-Z]/.test(token))
    return `"${token}" isn't supported (${where}).`;
  const what = /\s/.test(token) ? "a space" : `"${token}"`;
  return last
    ? `Math can't have ${what} here, ${where}.`
    : `Math can't start with ${what}.`;
};

export { GrammarError, grammarMessage };
