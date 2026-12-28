import math from "@math3d/custom-mathjs";

import { MathJsRule, ParserRule, ParserRuleType } from "./interfaces";
import MathJsParser from "./MathJsParser";
import {
  RegexpParserRule,
  pdiffRule,
  fractionRule,
  decorativeTextRule,
  validateParameters,
  subscriptRule,
  exponentRule,
  functionApplicationRule,
  functionCommandSpacingRule,
  relationRule,
  logicWordRule,
  casesRule,
  casesFactorRule,
  decoratedNameRule,
  primeRule,
  nullDelimiterRule,
  numberExponentRule,
  negatedGroupRule,
} from "./rules";

// MathLive serializes a single-digit root unbraced: \sqrt2.
const sqrtDigitRule = new RegexpParserRule(
  /\\sqrt(\d)/g,
  (match) => `\\sqrt{${match[1]}}`,
);

const cdotRule = new RegexpParserRule(/\\cdot/g, " * ");

// \div is the ÷ sign; without this rule it would become a call to `div`.
const divideRule = new RegexpParserRule(/\\div(?![a-zA-Z])/g, " / ");

const fenceLRule = new RegexpParserRule(/\\left|\\right/g, "");

const brackRule = new RegexpParserRule(/\\(?<side>[lr])brack/g, (match) => {
  if (match.groups?.side === "l") return "[";
  if (match.groups?.side === "r") return "]";
  throw new Error("Unexpected: Side not matched.");
});

const leftBraceRule = new RegexpParserRule(/\\lbrace|\{/g, "(");
const rightBraceRule = new RegexpParserRule(/\\rbrace|\}/g, ")");

const spaceRule = new RegexpParserRule(/[~\s]+/g, " ");

const backslashRule = new RegexpParserRule(/\\/g, " ");

// mathjs reads a number starting 0b, 0o or 0x as a binary, octal or hex
// literal; a space makes 0x the product 0·x, except inside a name like a_0x.
const zeroPrefixRule = new RegexpParserRule(
  /(?<![\p{L}\p{N}_$])0(?=[box])/gu,
  "0 ",
);

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const simplifyRule: MathJsRule = {
  type: ParserRuleType.MathJs,
  transform: (node) => {
    if (math.isFunctionAssignmentNode(node)) {
      // eslint-disable-next-line no-param-reassign
      node.expr = math.simplify(node.expr);
    } else if (math.isAssignmentNode(node)) {
      // eslint-disable-next-line no-param-reassign
      node.value = math.simplify(node.value);
    }
    return node;
  },
};

const parserRules: ParserRule[] = [
  // First, so every later rule sees an accented name as an ordinary name.
  decoratedNameRule,
  // Before any rule that rewrites the LaTeX a subscript holds, so it reads and
  // reports what the user typed.
  subscriptRule,
  // After subscriptRule, whose message names a prime in a subscript.
  primeRule,
  // Before the rules that rewrite the `\\`, braces, `\left` and `\text{…}` it reads.
  casesRule,
  nullDelimiterRule,
  // Before decorativeTextRule, which strips the `\operatorname` this rule reads.
  logicWordRule,
  relationRule,
  functionCommandSpacingRule,
  fractionRule,
  sqrtDigitRule,
  exponentRule,
  decorativeTextRule,
  cdotRule,
  divideRule,
  fenceLRule,
  brackRule,
  leftBraceRule,
  rightBraceRule,
  backslashRule,
  spaceRule,
  validateParameters,
  zeroPrefixRule,
  // These two are the last text rules, so they read the numbers, names, groups
  // and signs mathjs will.
  numberExponentRule,
  negatedGroupRule,
  // MathJS rules
  pdiffRule,
  functionApplicationRule,
  // After functionApplicationRule, which lets a call follow `\sin x`, as in
  // `\sin x\sqrt{2}`, but no group in parentheses.
  casesFactorRule,
  // simplifyRule,
];

const getLatexParser = () => new MathJsParser(parserRules);
const latexParser = getLatexParser();

export { getLatexParser, latexParser };
