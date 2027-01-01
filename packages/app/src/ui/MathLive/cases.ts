import type { MathfieldElement } from "@math3d/math-live";
import { isOtherwiseCondition } from "@math3d/parser";
import { depthAt, enclosing, latexAt, setCaret } from "./atoms";

/*
 * MathLive's API can't say which environment or cell holds the caret, so this
 * module reads it from the field's atoms (atoms.ts). Beside the ordering
 * noted there, it relies on three more things MathLive (0.112) doesn't
 * document:
 * - each cell of an environment starts with an atom whose LaTeX is empty;
 * - a trusted keydown whose default is prevented clears the shortcut buffer;
 * - the context menu is drawn inside the field, with `role="menu"`.
 * The E2E tests in mathfield.test.ts catch a change to any of them.
 */

const ENVIRONMENT = /^\\begin\{([a-zA-Z*]+)\}/;
const CASES_ENVIRONMENTS = ["cases", "dcases", "rcases"];

type Environment = {
  name: string;
  /** The offset of its first atom; the offset before it is just before the environment. */
  start: number;
  /** The environment's own offset; a caret there sits just after it. */
  end: number;
  /** The offset that starts each cell, in reading order. */
  cellStarts: number[];
  rows: number;
};

/**
 * The rows in an environment's LaTeX: its `\\` outside braces and nested
 * environments, plus one.
 */
const countRows = (latex: string): number => {
  let depth = 0;
  let rows = 1;
  const tokens = latex.matchAll(
    /\\begin\{[^}]*\}|\\end\{[^}]*\}|\\\\|\\[^]|[{}]/g,
  );
  Array.from(tokens, ([token]) => token).forEach((token) => {
    if (token === "{" || token.startsWith("\\begin{")) depth += 1;
    else if (token === "}" || token.startsWith("\\end{")) depth -= 1;
    else if (token === "\\\\" && depth === 1) rows += 1;
  });
  return rows;
};

/** The innermost environment around the caret, or null if there is none. */
const environmentAtCaret = (mf: MathfieldElement): Environment | null => {
  const end = enclosing(mf, mf.position).find((offset) =>
    ENVIRONMENT.test(latexAt(mf, offset)),
  );
  if (end === undefined) return null;
  const latex = latexAt(mf, end);
  const depth = depthAt(mf, end);
  let start = end;
  while (start > 0 && depthAt(mf, start - 1) > depth) start -= 1;
  const cellStarts: number[] = [];
  for (let o = start; o < end; o += 1) {
    if (depthAt(mf, o) === depth + 1 && !latexAt(mf, o)) cellStarts.push(o);
  }
  return {
    name: latex.match(ENVIRONMENT)?.[1] ?? "",
    start,
    end,
    cellStarts,
    rows: countRows(latex),
  };
};

/** The innermost environment around the caret, if it is a `cases`. */
const casesAtCaret = (mf: MathfieldElement) => {
  const env = environmentAtCaret(mf);
  return env && CASES_ENVIRONMENTS.includes(env.name) ? env : null;
};

/** The offset of a cell's last atom, or of its start when it is empty. */
const cellEnd = (env: Environment, cell: number) =>
  (env.cellStarts[cell + 1] ?? env.end) - 1;

const cellLatex = (mf: MathfieldElement, env: Environment, cell: number) => {
  const start = env.cellStarts[cell];
  const end = cellEnd(env, cell);
  return start === undefined || end <= start ? "" : mf.getValue(start, end);
};

/** The caret's cell: the last that starts at or before it. */
const caretCell = (mf: MathfieldElement, env: Environment) =>
  env.cellStarts.findLastIndex((start) => start <= mf.position);

type CasesPosition = {
  row: number;
  column: number;
  rows: number;
  /** The caret's row is the last one and its condition is "otherwise", "else" or empty. */
  otherwise: boolean;
};

/** Where the caret is in the innermost `cases`, or null if it isn't in one. */
const casesPosition = (mf: MathfieldElement): CasesPosition | null => {
  const env = casesAtCaret(mf);
  if (!env) return null;
  const columns = Math.ceil(env.cellStarts.length / env.rows);
  const cell = caretCell(mf, env);
  const row = Math.floor(cell / columns);
  const condition = columns > 1 ? cellLatex(mf, env, row * columns + 1) : "";
  return {
    row,
    column: cell % columns,
    rows: env.rows,
    otherwise: row === env.rows - 1 && isOtherwiseCondition(condition),
  };
};

/**
 * Moves the caret to the next (1) or previous (-1) cell of the innermost
 * `cases`, in reading order: value, condition, next row. Forward lands at the
 * cell's start, backward at its end, as arrow keys would. Returns false, with
 * the caret unmoved, when there is no such cell.
 */
const moveToCell = (mf: MathfieldElement, direction: 1 | -1): boolean => {
  const env = casesAtCaret(mf);
  if (!env) return false;
  const target = caretCell(mf, env) + direction;
  if (target < 0 || target >= env.cellStarts.length) return false;
  setCaret(mf, direction === 1 ? env.cellStarts[target] : cellEnd(env, target));
  return true;
};

/**
 * Puts the caret just after (1) or before (-1) the innermost `cases`, so Tab
 * from its last cell continues past it rather than into text or a toolbar.
 */
const leaveCases = (mf: MathfieldElement, direction: 1 | -1) => {
  const env = casesAtCaret(mf);
  if (!env) return;
  setCaret(mf, direction === 1 ? env.end : env.start - 1);
};

/** Adds a piece above or below the caret's; below "otherwise" goes above it. */
const addPiece = (mf: MathfieldElement, where: "above" | "below") => {
  const position = casesPosition(mf);
  if (!position) return;
  const above = where === "above" || position.otherwise;
  mf.executeCommand(above ? "addRowBefore" : "addRowAfter");
};

/** Removes the caret's piece, unless it is the only one. */
const removePiece = (mf: MathfieldElement) => {
  const position = casesPosition(mf);
  if (!position || position.rows === 1) return;
  mf.executeCommand("removeRow");
};

const isModEnter = (event: KeyboardEvent) =>
  event.key === "Enter" && (event.ctrlKey || event.metaKey || event.altKey);

/**
 * Whether the field's context menu has focus. Its keys reach the field's
 * listeners, because MathLive draws the menu inside the field.
 */
const menuHasFocus = (mf: MathfieldElement) =>
  !!mf.shadowRoot?.activeElement?.closest('[role="menu"]');

/**
 * Tab and shift+Tab move between a `cases`'s cells, and out of it from the
 * last or first. Enter and Ctrl/Cmd/Alt+Enter add a piece (shift+Alt+Enter
 * above). Register it in the capture phase, so it runs before MathLive's
 * keyboard handling.
 */
const handleCasesKeydown = (mf: MathfieldElement, event: KeyboardEvent) => {
  const consume = () => {
    event.preventDefault();
    event.stopPropagation();
  };
  // Enter in the open context menu runs the menu's highlighted command.
  if (event.key === "Enter" && menuHasFocus(mf)) return;
  if (event.key === "Tab" && !event.ctrlKey && !event.metaKey) {
    if (!casesPosition(mf)) return;
    const direction = event.shiftKey ? -1 : 1;
    if (!moveToCell(mf, direction)) leaveCases(mf, direction);
    // Prevented but not stopped: MathLive takes a trusted, prevented keydown as
    // handled and clears its shortcut buffer, so `w`, Tab, `hat` can't make
    // `\hat{w}`.
    event.preventDefault();
    return;
  }
  if (isModEnter(event)) {
    addPiece(mf, event.shiftKey && event.altKey ? "above" : "below");
    consume();
    return;
  }
  if (event.key === "Enter" && !event.shiftKey) {
    if (!casesPosition(mf)) return;
    addPiece(mf, "below");
    consume();
  }
};

export { casesPosition, addPiece, removePiece, handleCasesKeydown };
export type { CasesPosition };
