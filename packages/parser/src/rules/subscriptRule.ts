import { ParserRuleType, TextParserRule, TextRuleError } from "../interfaces";
import { FUNCTION_ARITY } from "./functionNames";
import {
  DECORATIVE_COMMANDS,
  findNestedExpression,
  isNameCommand,
} from "./util";

/** LaTeX in a subscript that this rule rejects, with a message for the user. */
class SubscriptError extends TextRuleError {}

const LEAVE = "Delete it, then press → to leave the subscript.";

const NAME_CHAR = /[a-zA-Z0-9]/;

const SIGNS: Record<string, string> = { "+": "$plus", "-": "$minus" };

/** How a user sees what they typed, when it differs from its LaTeX. */
const SHOWN: Record<string, string> = {
  "-": "−",
  cdot: "·",
  times: "×",
  le: "≤",
  ge: "≥",
  ne: "≠",
  lt: "<",
  gt: ">",
  pm: "±",
  infty: "∞",
  prime: "′",
  perp: "⊥",
  parallel: "∥",
  to: "→",
  lbrack: "[",
  rbrack: "]",
  lbrace: "{",
  rbrace: "}",
  vert: "|",
  mid: "|",
  div: "÷",
  sqrt: "√",
  neq: "≠",
  leq: "≤",
  geq: "≥",
  land: "∧",
  partial: "∂",
  lvert: "|",
  rvert: "|",
};

const sign = (text: string): string | undefined =>
  Object.hasOwn(SIGNS, text) ? SIGNS[text] : undefined;

/** How a user sees `token` (`+`, `\cdot`, `\{`); none for a word like `\text`. */
const shown = (token: string): string | undefined => {
  const bare = token.replace(/^\\/, "");
  if (Object.hasOwn(SHOWN, bare)) return SHOWN[bare];
  return bare.length === 1 ? bare : undefined;
};

const SPACES = /\\[ ,;:!]|[\s~]/g;
const LEADING_SPACE = new RegExp(`^(?:${SPACES.source})`);

// Function names join as words; `\div` is the ÷ sign, not the function div.
const WORD_COMMANDS = Object.keys(FUNCTION_ARITY).filter((n) => n !== "div");

/** `token` (`+`, `\cdot`, `\text`) can't go in a subscript. */
const cantGo = (token: string, here = "") => {
  const symbol = shown(token);
  const what = symbol ? `"${symbol}"` : "This";
  return new SubscriptError(`${what} can't go in a subscript${here}. ${LEAVE}`);
};

/** The braced group at `open`, or throws. */
const groupAt = (tex: string, open: number) => {
  const range = findNestedExpression(tex, "{", "}", open);
  if (!range) throw cantGo("");
  return { content: tex.slice(range.start + 1, range.end - 1), end: range.end };
};

/**
 * Where the subscript after the `_` at `sub` ends: after its braced group or
 * its one token. -1 if no subscript follows.
 */
const subscriptEnd = (tex: string, sub: number): number => {
  const next = tex[sub + 1] ?? "";
  if (next === "{") return groupAt(tex, sub + 1).end;
  if (NAME_CHAR.test(next) || sign(next)) return sub + 2;
  const command = /^\\([a-zA-Z]+)/.exec(tex.slice(sub + 1));
  if (command && isNameCommand(command[1])) {
    return sub + 1 + command[0].length;
  }
  return -1;
};

/**
 * The name a subscript joins as, from its braced group or its one token:
 * `+` → `$plus`, `\theta` → `theta`, `{\alpha_{\beta}}` → `alpha_beta`.
 */
const subscriptName = (token: string): string => {
  if (!token.startsWith("{")) return sign(token) ?? token.replace(/^\\/, "");
  const group = token.slice(1, -1);
  const lone = sign(group.trim());
  if (lone) return lone;
  const empty = () =>
    new SubscriptError("Fill in the subscript, or delete it.");
  if (/^\s*\\placeholder\{[^{}]*\}\s*$/.test(group)) throw empty();
  let text = group;
  let name = "";
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const char = text[i];
    const command = /^\\([a-zA-Z]+)\s*/.exec(rest);
    const accent = /^\$[a-zA-Z]+/.exec(rest)?.[0];
    const space = LEADING_SPACE.exec(rest)?.[0];
    if (space) {
      i += space.length;
    } else if (NAME_CHAR.test(char)) {
      name += char;
      i += 1;
    } else if (accent) {
      // decoratedNameRule's output: `\hat{e}` is `e$hat` by now.
      name += accent;
      i += accent.length;
    } else if (char === "_") {
      const end = subscriptEnd(text, i);
      if (end < 0) throw cantGo("_");
      if (text.slice(end).replace(SPACES, "") !== "") {
        throw new SubscriptError(
          "A nested subscript must come last in its subscript.",
        );
      }
      name += `_${subscriptName(text.slice(i + 1, end))}`;
      i = end;
    } else if (
      char === "{" ||
      DECORATIVE_COMMANDS.includes(command?.[1] ?? "")
    ) {
      // Braces and upright text read as if they weren't there, so the checks
      // here cover their contents too.
      const { content, end } = groupAt(text, i + (command?.[0].length ?? 0));
      text = text.slice(0, i) + content + text.slice(end);
    } else if (
      command &&
      (isNameCommand(command[1]) || WORD_COMMANDS.includes(command[1]))
    ) {
      name += command[1];
      i += command[0].length;
    } else if (command?.[1] === "frac") {
      throw new SubscriptError(`A fraction can't go in a subscript. ${LEAVE}`);
    } else if (command?.[1] === "left" || command?.[1] === "right") {
      const [, delimiter = "("] =
        /^\\(?:left|right)\s*(\\[a-zA-Z]+|\\.|.)/.exec(rest) ?? [];
      throw cantGo(delimiter);
    } else if (command) {
      throw cantGo(command[0].trim());
    } else if (sign(char)) {
      throw cantGo(char, " here");
    } else {
      throw cantGo(char === "\\" ? text.slice(i, i + 2) : char);
    }
  }
  if (name === "") throw empty();
  return name;
};

/**
 * The subscript after the `_` at `sub`, as the name it joins, and where it
 * ends; null if none follows.
 */
const readSubscript = (
  tex: string,
  sub: number,
): { name: string; end: number } | null => {
  const end = subscriptEnd(tex, sub);
  if (end < 0) return null;
  return { name: subscriptName(tex.slice(sub + 1, end)), end };
};

/**
 * A subscript is `_` and one letter, digit, Greek letter, sign or braced group,
 * as in LaTeX, and joins the name: `x_{12foo}` → `x_12foo`, `v_{\theta}` →
 * `v_theta`, `v_{+}` → `v_$plus`. Anything else in a subscript throws.
 * A letter or digit after the subscript is spaced off: `a_12x` is a₁·2·x.
 */
const subscriptRule: TextParserRule = {
  type: ParserRuleType.Text,
  transform: (tex) => {
    let out = "";
    let from = 0;
    for (let sub = tex.indexOf("_"); sub >= 0; sub = tex.indexOf("_", from)) {
      const subscript = readSubscript(tex, sub);
      if (subscript) {
        const { name, end } = subscript;
        const space = NAME_CHAR.test(tex[end] ?? "") ? " " : "";
        out += `${tex.slice(from, sub)}_${name}${space}`;
        from = end;
      } else {
        out += tex.slice(from, sub + 1);
        from = sub + 1;
      }
    }
    return out + tex.slice(from);
  },
};

export default subscriptRule;
export { SIGNS, SubscriptError, WORD_COMMANDS, subscriptEnd };
