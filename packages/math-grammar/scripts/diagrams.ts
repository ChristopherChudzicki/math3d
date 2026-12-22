// Draws ADR-0014's railroad diagrams from grammar.peggy: `yarn workspace @math3d/math-grammar diagrams`.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tracks } from "peggy-tracks";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Each sheet's rules, in the order drawn. */
const SHEETS: Record<string, string[]> = {
  expressions: ["Expr", "Item", "Scripts", "Arg"],
  atoms: [
    "Atom",
    "Fence",
    "Braced",
    "Frac",
    "Root",
    "Accent",
    "Operator",
    "Function",
    "Symbol",
    "End",
  ],
  cases: ["Cases", "Rows", "Row"],
};
const MAX_WIDTH = 860;
const GAP = 14;

const OPENING =
  /^<svg class="railroad-diagram" width="([\d.]+)" height="([\d.]+)"[^>]*>/;
const STYLE = /<style>[^]*?<\/style>/;

const grammar = readFileSync(at("../grammar.peggy"), "utf8");

/** One rule's diagram as peggy-tracks draws it: its size, its style sheet and its body. */
const drawRule = (rule: string) => {
  // peggy-tracks' types leave `toStandalone` off the diagram a `start` rule gives.
  const diagram = tracks({ text: grammar, start: rule, parserOptions: {} });
  const svg = (diagram as unknown as { toStandalone: () => string })
    .toStandalone()
    // A label shows a literal as the grammar file spells it; halve its backslashes.
    .replaceAll("\\\\", "\\");
  const opening = OPENING.exec(svg);
  const style = STYLE.exec(svg);
  if (!opening || !style) throw new Error(`Unexpected SVG for ${rule}.`);
  return {
    width: Number(opening[1]),
    height: Number(opening[2]),
    // The sheet is not a railroad-diagram, so that rule's background would not reach it.
    style: style[0].replace(/svg\.railroad-diagram\s*\{[^}]*\}/, ""),
    body: svg
      .slice(opening[0].length, svg.lastIndexOf("</svg>"))
      .replace(style[0], ""),
  };
};

/** The rules' diagrams in rows, left to right, wrapping at `MAX_WIDTH`. */
const drawSheet = (rules: string[]): string => {
  let x = GAP;
  let y = GAP;
  let rowHeight = 0;
  let sheetWidth = 0;
  const drawn = rules.map(drawRule);
  const placed = drawn.map(({ width, height, body }) => {
    if (x > GAP && x + width > MAX_WIDTH) {
      x = GAP;
      y += rowHeight + GAP;
      rowHeight = 0;
    }
    const svg = `<svg class="railroad-diagram" x="${x}" y="${y}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
    x += width + GAP;
    rowHeight = Math.max(rowHeight, height);
    sheetWidth = Math.max(sheetWidth, x);
    return svg;
  });
  const sheetHeight = y + rowHeight + GAP;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetWidth}" height="${sheetHeight}" viewBox="0 0 ${sheetWidth} ${sheetHeight}">`,
    `<rect width="100%" height="100%" style="fill:#f7f5f2;stroke:none"/>`,
    drawn[0].style,
    ...placed,
    "</svg>",
    "",
  ].join("\n");
};

/** Each diagram's path and contents. */
const diagrams = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(SHEETS).map(([name, rules]) => [
      at(`../../../docs/adr/0014/${name}.svg`),
      drawSheet(rules),
    ]),
  );

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  Object.entries(diagrams()).forEach(([path, text]) =>
    writeFileSync(path, text),
  );
}

export { diagrams };
