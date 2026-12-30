/**
 * Legacy audit, pass 4, step 3: what an edit in a MathLive field does to a
 * stored string (docs/reports/legacy-audit/2026-12-08-pass4-spec.md).
 */
import math from "@math3d/custom-mathjs";
import {
  latexParser,
  nodeText,
  nonAsciiChars,
  type ValidatedParseable,
} from "@math3d/parser";
import type { Edit, RoundTrip, StringEntry } from "./io";
import type { Role } from "./strings";

export type Parsed = { ok: true; tree: string } | { ok: false; error: string };

/** Least serious first. */
export const CLASSES = [
  "identical",
  "same_parse",
  "both_fail",
  "fixed_on_edit",
  "unsettled",
  "meaning_change",
  "breaks_on_edit",
] as const;
export type Class = (typeof CLASSES)[number];

/** The more serious of two classes. */
export const worse = (a: Class, b: Class): Class =>
  CLASSES.indexOf(a) >= CLASSES.indexOf(b) ? a : b;

const PARSEABLE: Record<Role, (latex: string) => ValidatedParseable> = {
  expr: (latex) => latex,
  lhs: (lhs) => ({ type: "assignment", lhs, rhs: "0" }),
  // As the parser reads an item function's parameters, but named, so that
  // the reading prints them.
  param: (param) => ({
    type: "assignment",
    lhs: `_f(${param})`,
    rhs: "0",
    appWritten: "lhs",
  }),
};

/**
 * The parser's reading of `latex` in `role`: its rewritten expression, read
 * back by mathjs and printed with every operation parenthesized, so grouping
 * parentheses drop out.
 */
export const parse = (latex: string, role: Role): Parsed => {
  let text: string;
  try {
    text = nodeText(latexParser.parse(PARSEABLE[role](latex)));
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
  try {
    const tree = math.parse(text).toString({
      parenthesis: "all",
      implicit: "show",
    });
    return { ok: true, tree };
  } catch {
    return { ok: true, tree: text };
  }
};

/**
 * How the value an edit stores compares with the original, in every role the
 * string has: the worst class, and the roles that give it.
 */
export const compare = (
  original: string,
  stored: string,
  roles: Role[],
): {
  class: Class;
  roles: Role[];
  parsed: Record<string, [Parsed, Parsed]>;
} => {
  if (stored === original) return { class: "identical", roles, parsed: {} };
  const parsed: Record<string, [Parsed, Parsed]> = {};
  const byRole = roles.map((role) => {
    const a = parse(original, role);
    const b = parse(stored, role);
    parsed[role] = [a, b];
    let c: Class;
    if (a.ok && b.ok) c = a.tree === b.tree ? "same_parse" : "meaning_change";
    else if (a.ok) c = "breaks_on_edit";
    else if (b.ok) c = "fixed_on_edit";
    else c = "both_fail";
    return { role, c };
  });
  const result = byRole.reduce<Class>((w, r) => worse(w, r.c), "identical");
  return {
    class: result,
    roles: byRole.filter((r) => r.c === result).map((r) => r.role),
    parsed,
  };
};

/**
 * Whether `latex` has a bracket MathLive loads as a lone atom, which its
 * smart fence can't pair: `[` or `]` without `\left` or `\right`, and the
 * same for `\lbrack` and `\rbrack`.
 */
export const hasPlainBracket = (latex: string): boolean =>
  /(?<!\\left|\\right)(\[|\]|\\[lr]brack(?![a-zA-Z]))/.test(
    // A root's index, \sqrt[3]{x}, is not a fence.
    latex.replace(/\\sqrt\[[^\]]*\]/g, ""),
  );

/** The parts of `a` and `b` that differ, after their common prefix and suffix. */
const differingParts = (a: string, b: string): [string, string] => {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start += 1;
  }
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  ) {
    end += 1;
  }
  return [a.slice(start, a.length - end), b.slice(start, b.length - end)];
};

/**
 * The part of `a` and `b` that differs, with each number written 0 so that
 * like changes group together.
 */
export const changeSignature = (a: string, b: string): string => {
  if (a.replace(/\s/g, "") === b.replace(/\s/g, "")) return "whitespace";
  const zeroed = differingParts(a, b).map((s) => s.replace(/\d+/g, "0"));
  return `${zeroed[0]} → ${zeroed[1]}`;
};

const count = (s: string, c: string) => s.split(c).length - 1;

/**
 * The non-ASCII characters of `a` that occur fewer times in `b`, unless `b`
 * only deletes part of `a`.
 */
export const rewrittenChars = (a: string, b: string): string[] =>
  differingParts(a, b)[1]
    ? nonAsciiChars(a).filter((c) => count(b, c) < count(a, c))
    : [];

/**
 * Backspace inside a `\log`'s base deletes the whole `\log_{…}`, in any
 * stored `\log_b`. A MathLive bug tracked apart from pass 4, so its edits are
 * left out.
 */
export const dropsLogBase = (a: string, b: string) =>
  count(a, "\\log_") > count(b, "\\log_");

/** The MathLive behaviours pass 4 has found to change a stored string on edit. */
export const CAUSES = {
  /**
   * A non-ASCII character is written back as ASCII: `γ` → `\gamma`,
   * `−` → `-`, `ℝ` → `\mathbb{R}`.
   */
  non_ascii: (a: string, b: string) => rewrittenChars(a, b).length > 0,
  /** An unbraced exponent is one character: `x^(2)` → `x^{(}2)`, `x^.5` → `x^{.}5`. */
  unbraced_superscript: (a: string, b: string) =>
    /\^[(.]/.test(a) && /\^\{[(.]\}/.test(b),
  /**
   * A plain `(` nested in a function's plain `(…)` is dropped, and a later
   * group's can be too: `\sin((a))` → `\sin(a))`, `\exp(-(a))*(b)` →
   * `\exp(-a)*b)` (arnog/mathlive#3141).
   */
  paren_dropped: (a: string, b: string) => count(a, "(") > count(b, "("),
  /** A second subscript or exponent joins the first: `a_{1,b}_2` → `a_{1,b2}`. */
  double_script: (a: string, b: string) =>
    (a.match(/([_^])\{[^{}]*\}\1/g) ?? []).some((m) => !b.includes(m)),
  /** `z'` becomes `z^{\prime}`. */
  prime: (a: string, b: string) => a.includes("'") && b.includes("\\prime"),
} as const;
export type Cause = keyof typeof CAUSES | "other";

/** Which of CAUSES explain the change from `a` to `b`. */
export const causes = (a: string, b: string): Cause[] => {
  const found = (Object.keys(CAUSES) as (keyof typeof CAUSES)[]).filter((c) =>
    CAUSES[c](a, b),
  );
  return found.length ? found : ["other"];
};

/** A meaning change or an edit that breaks a string: a silent change. */
export const CANDIDATE: Class[] = ["meaning_change", "breaks_on_edit"];

/** How a string fares under a set of edits. */
export type Outcome = {
  class: Class;
  /** The value stored by the first edit of that class. */
  edited?: string;
  /** The roles in which that edit gives the class. */
  roles?: Role[];
  parsed?: Record<string, [Parsed, Parsed]>;
  signature?: string;
  /** For a candidate: the causes of every candidate edit. */
  causes?: Cause[];
};

export const outcome = (s: StringEntry, edits: Edit[]): Outcome => {
  let result: Outcome = { class: "identical" };
  const found = new Set<Cause>();
  edits.forEach((e) => {
    if (!e.settled || e.stored === null) {
      if (worse(result.class, "unsettled") !== result.class) {
        result = {
          class: "unsettled",
          ...(e.stored !== null && {
            edited: e.stored,
            signature: changeSignature(s.latex, e.stored),
          }),
        };
      }
      return;
    }
    if (dropsLogBase(s.latex, e.stored)) return;
    const c = compare(s.latex, e.stored, s.roles);
    if (CANDIDATE.includes(c.class)) {
      causes(s.latex, e.stored).forEach((x) => found.add(x));
    }
    if (worse(result.class, c.class) !== result.class) {
      result = {
        class: c.class,
        edited: e.stored,
        roles: c.roles,
        parsed: c.parsed,
        signature: changeSignature(s.latex, e.stored),
      };
    }
  });
  return CANDIDATE.includes(result.class)
    ? { ...result, causes: [...found] }
    : result;
};

export const FLAGS = [
  "plain_bracket",
  "mathlive_error",
  "load_differs",
  "non_ascii_kept",
] as const;

export type Verdict = Outcome & {
  latex: string;
  flags: string[];
  /** The outcome of the edits at the field's ends alone. */
  ends: Outcome;
  /** Every changed value the edits stored. */
  stored: string[];
  errors: string[];
  scenes: number;
  weight: number;
  top: StringEntry["top"];
  evaluated?: {
    key: string;
    times_accessed: number;
    itemId: string;
    path: string;
    differs: string[];
  }[];
};

/** A string's outcome under all its edits and under those at the ends. */
export const classify = (s: StringEntry, rt: RoundTrip): Verdict => {
  const flags: string[] = [];
  if (hasPlainBracket(s.latex)) flags.push("plain_bracket");
  const errors = rt.load?.errors ?? [];
  if (errors.length) flags.push("mathlive_error");
  if (rt.load && rt.load.value !== s.latex) flags.push("load_differs");
  const edits = rt.edits ?? [];
  const all: Outcome = rt.edits ? outcome(s, edits) : { class: "unsettled" };
  const ends = rt.edits
    ? outcome(
        s,
        edits.filter((e) => e.where !== "argument"),
      )
    : all;
  const stored = edits.flatMap((e) =>
    e.stored === null || e.stored === s.latex ? [] : [e.stored],
  );
  return {
    ...all,
    latex: s.latex,
    flags,
    ends,
    stored: [...new Set(stored)],
    errors,
    scenes: s.scenes,
    weight: s.weight,
    top: s.top,
  };
};
