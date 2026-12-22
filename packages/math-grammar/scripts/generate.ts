// Writes every file derived from grammar.peggy: `yarn workspace @math3d/math-grammar generate`.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import peggy from "peggy";
import { diagrams } from "./diagrams.ts";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const PARSER_TYPES = `export function parse(input: string): unknown;
export class SyntaxError extends Error {
  location: { start: { offset: number } };
}
`;

// The kinds of node grammar.json may hold. A reader in another language
// implements these and nothing else, so the grammar may use nothing else.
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

/** The grammar as JSON: Peggy's syntax tree without source positions and comments. */
const asJson = (grammar: string): string => {
  const { rules, imports, topLevelInitializer, initializer } =
    peggy.parser.parse(grammar);
  if (imports.length || topLevelInitializer || initializer) {
    throw new Error("grammar.json cannot hold an import or an initializer.");
  }
  return JSON.stringify({ rules }, (key, value) => {
    if (/location|comment/i.test(key)) return undefined;
    if (value?.type && !PORTABLE.has(value.type)) {
      throw new Error(`grammar.json cannot hold a ${value.type}.`);
    }
    if (value?.ignoreCase || value?.unicode) {
      throw new Error("grammar.json cannot hold a flagged literal or class.");
    }
    return value;
  });
};

/** Each derived file's path and contents. */
const generated = (): Record<string, string> => {
  const grammar = readFileSync(at("../grammar.peggy"), "utf8");
  // Ahead of time: Peggy builds a parser at run time with `eval`, which the
  // app's Content-Security-Policy forbids.
  const parser = peggy.generate(grammar, {
    output: "source",
    format: "es",
    warning: (_stage, message) => {
      throw new Error(message);
    },
  });
  return {
    [at("../src/generated/grammarParser.js")]: parser,
    [at("../src/generated/grammarParser.d.ts")]: PARSER_TYPES,
    [at("../src/generated/grammar.json")]: `${asJson(grammar)}\n`,
    ...diagrams(grammar),
  };
};

if (import.meta.main) {
  Object.entries(generated()).forEach(([path, text]) =>
    writeFileSync(path, text),
  );
}

export { generated };
