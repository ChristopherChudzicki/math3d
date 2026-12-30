// Writes every file derived from grammar.peggy: `yarn workspace @math3d/math-grammar generate`,
// which runs this twice: `checkGrammar` loads grammar.json at import, so after an
// edit the first run writes check_cases.json with the unedited grammar's answers.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import peggy from "peggy";
import {
  checkGrammar,
  GRAMMAR_WORDS,
  MAX_DEPTH,
  MAX_LENGTH,
} from "../src/checkGrammar.ts";
import { ACCEPTED, REFUSED } from "../src/examples.ts";
import { diagrams } from "./diagrams.ts";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// The kinds of node `checkGrammar` reads, and so all grammar.json may hold.
// A reader in another language implements the same twelve.
const PORTABLE = new Set([
  "rule",
  "rule_ref",
  "sequence",
  "choice",
  "optional",
  "zero_or_more",
  "one_or_more",
  "group",
  "literal",
  "class",
  "simple_and",
  "simple_not",
]);

/** What `asJson` reads of a node of Peggy's syntax tree. */
type SyntaxNode = {
  type: string;
  ignoreCase: boolean;
  unicode: boolean;
  inverted: boolean;
};

/** The grammar as JSON: Peggy's syntax tree without source positions, comments and flags. */
const asJson = (grammar: string): string => {
  const { rules, imports, topLevelInitializer, initializer } =
    peggy.parser.parse(grammar);
  if (imports.length || topLevelInitializer || initializer) {
    throw new Error("grammar.json cannot hold an import or an initializer.");
  }
  return JSON.stringify({ rules }, (key, value: unknown) => {
    if (/location|comment|ignoreCase|unicode|inverted/i.test(key)) {
      return undefined;
    }
    const node = value as Partial<SyntaxNode> | null | undefined;
    if (node?.type && !PORTABLE.has(node.type)) {
      throw new Error(`grammar.json cannot hold a ${node.type}.`);
    }
    if (node?.ignoreCase || node?.unicode || node?.inverted) {
      throw new Error("grammar.json cannot hold a flagged literal or class.");
    }
    return value;
  });
};

/**
 * What `checkGrammar` answers, for the Python reader's test: a text alone is
 * in the grammar, and a refused one has its reason and offset. With them, the
 * limit and the words that reader must share.
 */
const checkCases = (): string => {
  const tooDeep = MAX_DEPTH + 1;
  const texts = [
    ...Object.values({ ...ACCEPTED, ...REFUSED }).flat(),
    "x^{".repeat(MAX_DEPTH) + "}".repeat(MAX_DEPTH),
    "\\left(".repeat(tooDeep),
    // The stray closer buys no extra depth.
    `}${"x^{".repeat(tooDeep)}`,
    // A fence's end closes it.
    "\\left(x\\right)".repeat(tooDeep),
    // An environment is a group, and its end closes it.
    `\\begin{cases}1&2\\end{cases}${"\\begin{cases}1&".repeat(MAX_DEPTH)}`,
    // An escaped brace opens no group.
    "\\{".repeat(tooDeep),
    // The last ASCII character.
    "\x7F",
    // One character to Python, two units to JavaScript.
    "x\u{1D465}+é",
  ];
  const cases = texts.map((text) => {
    const check = checkGrammar(text);
    return JSON.stringify(
      check.ok ? [text] : [text, check.reason, check.offset],
    );
  });
  const words = JSON.stringify([...GRAMMAR_WORDS].sort());
  return `{"maxLength":${MAX_LENGTH},"words":${words},"cases":[\n${cases.join(",\n")}\n]}\n`;
};

const WEBSERVER = "../../../webserver/scenes/math_grammar";

/** Each derived file's path and contents. */
const generated = (): Record<string, string> => {
  const grammar = readFileSync(at("../grammar.peggy"), "utf8");
  // For Peggy's own checks (an undefined rule, left recursion, a repetition
  // that cannot end); the parser it builds is not kept.
  peggy.generate(grammar, {
    output: "source",
    warning: (_stage, message) => {
      throw new Error(message);
    },
  });
  const json = `${asJson(grammar)}\n`;
  return {
    [at("../src/generated/grammar.json")]: json,
    // The webserver deploys without packages/, so it has a copy.
    [at(`${WEBSERVER}/grammar.json`)]: json,
    [at(`${WEBSERVER}/check_cases.json`)]: checkCases(),
    ...diagrams(grammar),
  };
};

if (import.meta.main) {
  Object.entries(generated()).forEach(([path, text]) =>
    writeFileSync(path, text),
  );
}

export { generated };
