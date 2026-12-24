import type * as mjs from "mathjs";
import math from "@math3d/custom-mathjs";
import { MathJsRule, ParserRuleType, TextParserRule } from "../interfaces";
import { endsInName } from "./util";

/**
 * A problem with one cell of a `cases` environment, counted from 1. Not a
 * `TextRuleError`: on a definition's left side "Fill this in" would mislead,
 * since no `cases` can stand there.
 */
class PieceError extends Error {
  constructor(piece: number, cell: "value" | "condition", detail: string) {
    super(`Piece ${piece}, ${cell}: ${detail}`);
  }
}

/**
 * `read()`, with an error it throws naming the cell. An error from a nested
 * environment keeps its own piece: `Piece 2, value: piece 1, condition: …`.
 */
const inPiece = <T>(
  piece: number,
  cell: "value" | "condition",
  read: () => T,
): T => {
  try {
    return read();
  } catch (err) {
    const { message } = err as Error;
    throw new PieceError(
      piece,
      cell,
      err instanceof PieceError ? `p${message.slice(1)}` : message,
    );
  }
};

/**
 * The cells of each row of a `cases` body: rows end at `\\`, cells at `&`.
 * Separators inside braces or a nested environment, and an escaped `\&`,
 * don't count. The empty row after a trailing `\\` is dropped.
 */
const splitRows = (body: string): string[][] => {
  const rows: string[][] = [[]];
  let cell = "";
  let depth = 0;
  const endCell = () => {
    rows[rows.length - 1].push(cell.trim());
    cell = "";
  };
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (char === "\\" && depth === 0 && body[i + 1] === "\\") {
      endCell();
      rows.push([]);
      i += 1;
    } else if (char === "\\") {
      if (body.startsWith("begin{", i + 1)) depth += 1;
      if (body.startsWith("end{", i + 1)) depth -= 1;
      // An escaped character, or a command's first letter: never a separator.
      cell += char + (body[i + 1] ?? "");
      i += 1;
    } else {
      if (char === "{") depth += 1;
      if (char === "}") depth -= 1;
      if (char === "&" && depth === 0) endCell();
      else cell += char;
    }
  }
  endCell();
  const last = rows[rows.length - 1];
  if (rows.length > 1 && last.length === 1 && last[0] === "") rows.pop();
  return rows;
};

// Pasted LaTeX may write these in `\text`, `\textrm` or `\mbox`, capitalized
// or with trailing punctuation.
const OTHERWISE =
  /^\\(?:text|textrm|mbox)\{\s*(?:otherwise|else)\s*[,.;]?\s*\}$/i;
const LEADING_WORD = /^\\(?:text|textrm|mbox)\{\s*(?:if|for)\s*\}/i;
// A lone `=`, not part of `<=`, `>=`, `!=` or `==`.
const LONE_EQUALS = /(?<![<>!=])=(?!=)/g;

type CheckCell = (cell: string) => void;

/**
 * `text` without pasted LaTeX's `\quad` spacing and trailing punctuation. The
 * dot of a `\right.` stays, for nullDelimiterRule to report.
 */
const tidy = (text: string) =>
  text
    .replace(/\\q?quad(?![a-zA-Z])/g, " ")
    .trim()
    .replace(/(?<!\\right\s*)[,.;]$/, "")
    .trim();

/**
 * Whether a piece's condition, as LaTeX, means "otherwise": empty, or
 * `otherwise` or `else` in any spelling OTHERWISE allows. Only the last piece
 * may have one.
 */
const isOtherwiseCondition = (condition: string): boolean => {
  const text = tidy(condition);
  return text === "" || OTHERWISE.test(text);
};

/**
 * `cell` with its environments lowered, then tidied. Throws on a
 * `\placeholder{}`.
 */
const cleanCell = (cell: string, check: CheckCell | undefined): string => {
  // eslint-disable-next-line @typescript-eslint/no-use-before-define
  const lowered = lowerCases(cell, check);
  if (lowered.includes("\\placeholder{")) throw new Error("Fill this in.");
  return tidy(lowered);
};

/**
 * `rows` as one nested conditional, first match winning, NaN when none does.
 * Cells are read in order, so an error names the first bad one; `check`, if
 * given, runs on each cell that holds an expression.
 */
const lowerRows = (rows: string[][], check: CheckCell | undefined): string => {
  const last = rows.length - 1;
  const pieces = rows.map(([rawValue = "", rawCondition = "", ...extra], i) => {
    const piece = i + 1;
    const value = inPiece(piece, "value", () => {
      const text = cleanCell(rawValue, check);
      if (text === "") throw new Error("Add a value.");
      check?.(text);
      return text;
    });
    const condition = inPiece(piece, "condition", () => {
      if (extra.length > 0) {
        throw new Error(
          "A piece has a value and a condition; remove the extra &.",
        );
      }
      const text = cleanCell(rawCondition, check)
        .replace(LEADING_WORD, "")
        .trim();
      if (isOtherwiseCondition(text)) {
        if (i !== last) {
          throw new Error(
            text === ""
              ? "Add a condition; only the last piece can leave it empty."
              : 'Only the last piece can be "otherwise".',
          );
        }
        return null;
      }
      const comparison = text.replace(LONE_EQUALS, "==");
      check?.(comparison);
      return comparison;
    });
    return { value, condition };
  });
  const tail = pieces.reduceRight(
    (rest, { value, condition }) =>
      condition === null
        ? `(${value})`
        : `((${condition}) ? (${value}) : ${rest})`,
    "NaN",
  );
  return `(${tail})`;
};

/**
 * After a name, a conditional is written as a call of this: `x $$cases(…)`.
 * mathjs reads `x (…)` as a call of `x`, and in `1/x * (…)` only the `x`
 * divides, where `1/x\sqrt{9}` divides by the product. User text can't spell a
 * `$$` name.
 */
const CASES = "$$cases";

const BEGIN = /\\begin\{(?:cases|dcases|rcases)\}/;
const ENVIRONMENT_EDGE = /\\(begin|end)\{[a-zA-Z*]+\}/g;

/** Where the environment that begins at `start` has its `\end{…}`. */
const findEnd = (text: string, start: number) => {
  let depth = 0;
  const edge = new RegExp(ENVIRONMENT_EDGE);
  edge.lastIndex = start;
  for (let m = edge.exec(text); m; m = edge.exec(text)) {
    depth += m[1] === "begin" ? 1 : -1;
    if (depth === 0) return { body: m.index, after: m.index + m[0].length };
  }
  return null;
};

/**
 * `text` with each `cases`, `dcases` or `rcases` environment lowered to a
 * nested conditional, outermost first, so that an error in a nested piece
 * names the pieces around it too. `check`, if given, runs on each cell that
 * holds an expression, and its error is thrown naming the piece.
 */
const lowerCases = (text: string, check?: CheckCell): string => {
  let lowered = "";
  let rest = text;
  for (let begin = rest.match(BEGIN); begin; begin = rest.match(BEGIN)) {
    const start = begin.index ?? 0;
    const end = findEnd(rest, start);
    if (!end) break;
    const body = rest.slice(start + begin[0].length, end.body);
    const conditional = lowerRows(splitRows(body), check);
    // Only `rest` can end in a name: `lowered` ends in `)`.
    const factor = endsInName(rest, start)
      ? ` ${CASES}(${conditional})`
      : conditional;
    lowered += rest.slice(0, start) + factor;
    rest = rest.slice(end.after);
  }
  return lowered + rest;
};

const casesRule: TextParserRule = {
  type: ParserRuleType.Text,
  transform: (text) => lowerCases(text),
};

const unwrapCases = (node: mjs.MathNode): mjs.MathNode =>
  math.isFunctionNode(node) && node.fn.name === CASES
    ? unwrapCases(node.args[0])
    : node.map(unwrapCases);

/** Each `$$cases(…)` becomes what it holds. */
const casesFactorRule: MathJsRule = {
  type: ParserRuleType.MathJs,
  transform: unwrapCases,
};

export default casesRule;
export { casesFactorRule, lowerCases, isOtherwiseCondition, PieceError };
