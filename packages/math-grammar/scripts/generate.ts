// Writes the files generated from grammar.peggy: `yarn workspace @math3d/math-grammar generate`.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import peggy from "peggy";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const PARSER_TYPES = `export function parse(input: string): unknown;
export class SyntaxError extends Error {
  location: { start: { offset: number } };
}
`;

/** Each generated file's path and contents. */
const generated = (): Record<string, string> => {
  const grammar = readFileSync(at("../grammar.peggy"), "utf8");
  // Ahead of time: Peggy builds a parser at run time with `new Function`,
  // which the app's Content-Security-Policy forbids.
  const parser = peggy.generate(grammar, { output: "source", format: "es" });
  const { rules } = peggy.parser.parse(grammar);
  return {
    [at("../src/generated/grammarParser.js")]: parser,
    [at("../src/generated/grammarParser.d.ts")]: PARSER_TYPES,
    [at("../src/generated/grammar.json")]:
      // Without the source positions and comments Peggy records.
      `${JSON.stringify({ rules }, (key, value) => (/location|comment/i.test(key) ? undefined : value))}\n`,
  };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  Object.entries(generated()).forEach(([path, text]) =>
    writeFileSync(path, text),
  );
}

export { generated };
