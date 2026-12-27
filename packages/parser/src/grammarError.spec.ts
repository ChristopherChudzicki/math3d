import { describe, expect, test } from "vitest";
import { MAX_DEPTH, MAX_LENGTH } from "@math3d/math-grammar";
import type { MathNode } from "@math3d/mathscope";
import { GrammarError } from "./grammarError";
import { DetailedAssignmentError } from "./MathJsParser";
import { latexParser as parser } from "./parsers";
import { ParameterErrors } from "./rules";
import { PieceError } from "./rules/casesRule";
import { DecoratedNameError } from "./rules/decoratedNameRule";
import { PrimeError } from "./rules/primeRule";

const R = String.raw;

/** The error parsing `parseable` throws. */
const errorOf = (parseable: Parameters<typeof parser.parse>[0]): unknown => {
  try {
    parser.parse(parseable);
  } catch (err) {
    return err;
  }
  throw new Error("Parsed.");
};

describe("text outside the grammar is an error that says what and where", () => {
  test.each([
    // The parser's rules alone would read most of these.
    [R`\foo+1`, R`"\foo" isn't supported (at the start).`],
    [R`$x`, R`Math can't start with "$".`],
    [R`a b`, R`Math can't have a space here, after "a".`],
    [R`x^2^3`, R`Math can't have "^" here, after "x^2".`],
    [R`\hat\pi`, R`Math can't have "\pi" here, after "\hat".`],
    // In the grammar, though not on its own.
    [
      R`x_\operatorname{a}`,
      R`Math can't have "\operatorname" here, after "x_".`,
    ],
    [R`\sqrt{x`, R`This ends too soon: something is missing after "\sqrt{x".`],
    // A long text shows from the start of a command.
    [
      R`\alpha+\beta+\gamma+\foo`,
      R`"\foo" isn't supported (after "…+\gamma+").`,
    ],
    [
      R`1+\text{abcdefgh.}`,
      R`Math can't have "." here, after "…\text{abcdefgh".`,
    ],
  ])("%s", (latex, message) => {
    expect(errorOf(latex)).toEqual(new GrammarError(message));
  });

  test.each([
    [
      "[1,2,3]",
      `The "]" after "[1,2,3" isn't paired with an opening bracket. Delete the brackets and type them again.`,
    ],
    [
      R`\sin(x)`,
      R`The "(" after "\sin" isn't paired with a closing bracket. Delete the brackets and type them again.`,
    ],
    [
      R`\sqrt{|x|}`,
      R`The "|" after "\sqrt{" isn't paired with another bar. For an absolute value, type abs(x).`,
    ],
    [R`2*x`, R`Delete the "*" after "2" and type it again.`],
    [
      R`x\times y`,
      R`Math can't contain "×" (after "x"). For a product, type *. For a cross product, type cross(a,b).`,
    ],
    [
      R`\sqrt[3]{x}`,
      R`Only square roots are supported. For another root, use a power, like x^(1/3).`,
    ],
    [
      R`1+\begin{pmatrix}1\end{pmatrix}`,
      R`"pmatrix" isn't supported (after "1+"). For a vector, type it like [1,2,3].`,
    ],
  ])("%s has a message that says how to fix it", (latex, message) => {
    expect(errorOf(latex)).toEqual(new GrammarError(message));
  });

  // Typed again, the bracket would be refused again.
  test.each([
    [R`\sqrt(x)`, R`Math can't have "(" here, after "\sqrt".`],
    [R`\text{a(b)}`, R`Math can't have "(" here, after "\text{a".`],
  ])("%s does not say to type the bracket again", (latex, message) => {
    expect(errorOf(latex)).toEqual(new GrammarError(message));
  });

  test("text past a limit names the limit", () => {
    expect(errorOf("1".repeat(MAX_LENGTH + 1))).toEqual(
      new GrammarError("Math can't be longer than 50,000 characters."),
    );
    // Left to the rules, subscripts this deep take seconds, then overflow.
    expect(errorOf("x_{".repeat(MAX_DEPTH + 1))).toEqual(
      new GrammarError(
        "This has too many brackets, fractions or scripts inside one another. The limit is 40.",
      ),
    );
  });
});

describe("a bracket without its partner is an error, though the grammar takes it", () => {
  test.each([
    // The rules alone read these three: as sqrt(4)+(2), (1+sqrt(2)) and
    // [[1,2,3],[4,5,6]].
    [
      R`\sqrt{4)+(2}`,
      R`The ")" after "\sqrt{4" isn't paired with an opening bracket. Delete it. If it was meant to close a bracket, delete both and type them again.`,
    ],
    [
      R`(1+\sqrt{2)}`,
      `The "(" at the start isn't paired with a closing bracket. Type its closing bracket, or delete it.`,
    ],
    [
      R`\left[\left[1,2,3],[4,5,6\right]\right]`,
      R`The "]" after "…[\left[1,2,3" isn't paired with an opening bracket. Delete it. If it was meant to close a bracket, delete both and type them again.`,
    ],
    // The rules alone read both of these as 1+2 in parentheses.
    [
      R`\left(1+2\right\}`,
      `The "(" at the start is paired with "}". Delete the brackets and type them again.`,
    ],
    [
      R`3-\left\lbrace1+2\right)`,
      `The "{" after "3-" is paired with ")". Delete the brackets and type them again.`,
    ],
    // The rules alone read this as sqrt(4)+(2).
    [
      R`\sqrt{4\left)+\right(2}`,
      R`The ")" after "\sqrt{4" is paired with "(". Delete the brackets and type them again.`,
    ],
    // mathjs's own message would be "Parenthesis ) expected (char 3)".
    [
      R`\left(1,2\right\rbrack`,
      `The "(" at the start is paired with "]". Delete the brackets and type them again.`,
    ],
  ])("%s", (latex, message) => {
    expect(errorOf(latex)).toEqual(new GrammarError(message));
  });

  test.each([
    [R`\left\lbrace1+2\right\rbrace`, 3],
    [R`2\left\{\left(1+2\right)+1\right\rbrace`, 8],
    [R`\left[3,4\right\rbrack\left[1\right]`, 3],
  ])("%s, whose brackets pair, is %d", (latex, value) => {
    expect(parser.parse(latex).evaluate(new Map())).toBe(value);
  });
});

describe("a rule that rejects the text has the message", () => {
  test.each([
    ["f'", PrimeError],
    [R`\dot{x}`, DecoratedNameError],
    [R`\begin{cases}1&2&3\end{cases}`, PieceError],
  ])("%s", (latex, RuleError) => {
    expect(errorOf(latex)).toBeInstanceOf(RuleError);
  });

  // The null delimiter's own message says to delete a closing bracket, and
  // none shows.
  test("but not one about what surrounds an unsupported environment", () => {
    const pasted = R`\left\{\begin{array}{ll}1&x>0\\2&x\le0\end{array}\right.`;
    expect(errorOf(pasted)).toEqual(
      new GrammarError(
        R`"array" isn't supported (after "\left\{"). For a piecewise function, type cases.`,
      ),
    );
  });

  test("non-ASCII characters are all named, wherever the grammar stops", () => {
    expect(errorOf("a b+é+ñ")).toEqual(
      new Error(`Math can't contain "é", "ñ".`),
    );
  });

  test("an error a rule throws by accident is not shown", () => {
    // fractionRule finds no second argument.
    expect(errorOf(R`\frac{1}+2`)).toEqual(
      new GrammarError(R`Math can't have "+" here, after "\frac{1}".`),
    );
  });
});

describe("what a user wrote is checked", () => {
  const definition = (lhs: string, rhs: string) =>
    ({ type: "assignment", lhs, rhs }) as const;

  test("each side of a definition, on its own", () => {
    const err = errorOf(definition("f(x)", "1 2"));
    expect(err).toBeInstanceOf(DetailedAssignmentError);
    expect(err).toMatchObject({
      lhs: { message: expect.stringMatching(/^The "\)" after "f\(x"/) },
      rhs: { message: `Math can't have a space here, after "1".` },
    });
  });

  test("but no side the app wrote", () => {
    const read = (appWritten: "lhs" | "all") =>
      parser
        .parse({ ...definition("f(x)", "2 x"), appWritten })
        .evaluate(new Map()) as (x: number) => number;
    expect(read("all")(3)).toBe(6);
    expect(
      errorOf({ ...definition("f(x)", "2 x"), appWritten: "lhs" }),
    ).toMatchObject({
      lhs: undefined,
      rhs: expect.any(GrammarError),
    });
  });

  test("an item function's parameter, with the error on that parameter", () => {
    // Unchecked, `x ` would pass: mathjs reads `$$f(x ,y)` with no error.
    const err = errorOf({ type: "function", params: ["x ", "y"], rhs: "x+y" });
    expect(err).toMatchObject({ lhs: expect.any(ParameterErrors) });
    expect((err as { lhs: ParameterErrors }).lhs.paramErrors).toEqual({
      0: new GrammarError(`Math can't have a space here, after "x".`),
    });
  });

  test("an array's items", () => {
    expect(errorOf({ type: "array", items: ["1", "2 3"] })).toMatchObject({
      errors: [undefined, expect.any(GrammarError)],
    });
  });
});

describe("in every role, the grammar keeps out what the rules can't take", () => {
  type Parsed = Parameters<typeof parser.parse>[0];
  const ROLES: Record<string, (text: string) => Parsed> = {
    "an expression": (expr) => ({ type: "expr", expr }),
    "an array's item": (item) => ({ type: "array", items: [item] }),
    "a right side": (rhs) => ({ type: "assignment", lhs: "a", rhs }),
    "a left side": (lhs) => ({ type: "assignment", lhs, rhs: "1" }),
    "a parameter": (param) => ({
      type: "assignment",
      lhs: R`f\left(${param}\right)`,
      rhs: "1",
    }),
    "an item function's body": (rhs) => ({ type: "function", params: [], rhs }),
    "an item function's parameter": (param) => ({
      type: "function",
      params: [param],
      rhs: "1",
    }),
  };
  /** The names parsing `parseable` defines and reads, or "" if it is an error. */
  const namesIn = (parseable: Parsed): string => {
    try {
      const { name, dependencies } = parser.parse(parseable) as MathNode;
      return [name, ...dependencies].join(" ");
    } catch {
      return "";
    }
  };

  // The app's own names start with `$$`. A `\$` becomes a `$` after a space,
  // and an accent or a sign in a subscript writes one after a letter or `_`.
  test.each(Object.entries(ROLES))("%s spells no $$ name", (_role, inRole) => {
    const spellings = [
      "$$q",
      R`\$\$q`,
      R`\$\$_{q}`,
      R`\$\$\hat{q}`,
      R`\$_{\$q}`,
      R`\$\left(\$q\right)`,
      R`\$_{+}`,
    ];
    spellings.forEach((text) => {
      expect(namesIn(inRole(text)), text).not.toContain("$$");
    });
  });

  // Its node doesn't show an item function's parameters.
  test.each(["$$q", R`\$\$q`])("no parameter is named %s", (param) => {
    expect(() =>
      parser.parse({ type: "function", params: [param], rhs: "1" }),
    ).toThrow();
  });

  // mathjs reads a `#` as the start of a comment: `a#b` would be `a`, and the
  // left side `a=0#` would hide the right.
  test.each(Object.entries(ROLES))("%s holds no # comment", (_role, inRole) => {
    ["a#b", R`a\#b`, "a=0#", R`a=0\#`].forEach((text) => {
      expect(() => parser.parse(inRole(text)), text).toThrow();
    });
  });

  test("two escaped dollars are two names", () => {
    expect(parser.parse(R`\$\$q`).dependencies).toEqual(new Set(["$", "$q"]));
  });
});
