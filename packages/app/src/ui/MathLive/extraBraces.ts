import { checkGrammar } from "@math3d/math-grammar";

const TOKEN = /\\[a-zA-Z]+|\\[^]|[^]/g;

/** Each pair re-reads the whole text, so a page of code would hang the tab. */
const MAX_PAIRS = 25;

/** Where the "{" or `\left` at `open` ends, or -1 if it doesn't. */
const closeOf = (tokens: string[], open: number): number => {
  let depth = 0;
  return tokens.findIndex((token, i) => {
    if (i < open) return false;
    if (token === "{" || token === "\\left") depth += 1;
    if (token === "}" || token === "\\right") depth -= 1;
    return depth === 0;
  });
};

/**
 * `latex` with parentheses for each pair of braces the grammar refuses, one
 * that holds no argument: `1/{x+1}` as `1/\left(x+1\right)`. Only dropped, the
 * braces would leave another value, 1/x+1. If that doesn't bring `latex` inside
 * the grammar, it is returned as it came.
 */
const replaceExtraBraces = (latex: string): string => {
  let text = latex;
  let check = checkGrammar(text);
  for (let pairs = 0; !check.ok; pairs += 1) {
    const tokens: string[] = text.match(TOKEN) ?? [];
    const open = text.slice(0, check.offset).match(TOKEN)?.length ?? 0;
    const close = closeOf(tokens, open);
    if (pairs === MAX_PAIRS || tokens[open] !== "{" || close < 0) return latex;
    const inside = tokens.slice(open + 1, close);
    // Parentheses around all of `f(t)=t` would leave no definition, and
    // `x_{(1)}` is an error.
    const isAll =
      (tokens[open - 1] ?? "{") === "{" && (tokens[close + 1] ?? "}") === "}";
    // A second pair around `(a,b)` would make one argument of two.
    const isInParentheses =
      inside[0] === "\\left" &&
      inside[1] === "(" &&
      closeOf(inside, 0) === inside.length - 2;
    if (!isAll && !isInParentheses) {
      inside.unshift("\\left(");
      inside.push("\\right)");
    }
    tokens.splice(open, close - open + 1, ...inside);
    text = tokens.join("");
    check = checkGrammar(text);
  }
  return text;
};

export { replaceExtraBraces };
