import { describe, test, expect } from "vitest";
import invariant from "tiny-invariant";
import { DetailedAssignmentError } from "../MathJsParser";
import nodeText from "../nodeText";
import { latexParser as parser } from "../parsers";
import { ParameterErrors } from "./validateParameters";
import { DecoratedNameError } from "./decoratedNameRule";

const evaluate = (latex: string, scope: Record<string, unknown> = {}) =>
  parser.parse(latex).evaluate(new Map(Object.entries(scope)));

const expectDecoratedNameError = (err: unknown, message: string) => {
  expect(err).toBeInstanceOf(DecoratedNameError);
  expect(err).toHaveProperty("message", message);
};

/** The error parsing `parseable` throws. */
const parseError = (parseable: Parameters<typeof parser.parse>[0]) => {
  try {
    parser.parse(parseable);
  } catch (err) {
    invariant(err instanceof Error);
    return err;
  }
  throw new Error("Expected parser.parse to throw.");
};

describe("an accent makes a name of its own", () => {
  test.each([
    ["\\hat{e}", "e$hat"],
    ["\\hat{e}_{r}", "e$hat_r"],
    ["\\hat{e}_r", "e$hat_r"],
    ["\\hat{e_{r}}", "e$hat_r"],
    ["\\hat{e_{\\theta}}", "e$hat_theta"],
    ["\\vec{v}", "v$vec"],
    ["\\bar{x}", "x$bar"],
    ["\\tilde{y}", "y$tilde"],
    ["\\hat{\\theta}", "theta$hat"],
    ["v_{\\hat{e}}", "v_e$hat"],
    ["\\hat{i}_1", "i$hat_1"],
  ])("%s is %s", (latex, name) => {
    expect(parser.parse(latex).dependencies).toEqual(new Set([name]));
  });

  test.each([
    ["\\hat{i}", [1, 0, 0]],
    ["\\hat{\\imath}", [1, 0, 0]],
    ["\\hat{\\jmath}", [0, 1, 0]],
    ["\\hat{z}", [0, 0, 1]],
  ])("%s is the unit vector %o", (latex, expected) => {
    expect(evaluate(latex)).toEqual(expected);
  });
});

describe("a decorated name reads as any other name", () => {
  test.each([
    ["x\\hat{e}", { x: 2, e$hat: 3 }, 6],
    ["\\hat{e}x", { x: 2, e$hat: 3 }, 6],
    ["\\hat{e}\\frac{1}{2}", { e$hat: 3 }, 1.5],
    ["\\hat{\\theta}\\sin t", { theta$hat: 2, t: Math.PI / 2 }, 2],
    [
      String.raw`x\hat{e}\begin{cases}1 & x<0\\ 2 & \text{else}\end{cases}`,
      { x: 2, e$hat: 3 },
      12,
    ],
    ["\\hat{e}\\left(2\\right)", { e$hat: (t: number) => t + 1 }, 3],
    ["x_{1}\\hat{e}", { x_1: 2, e$hat: 3 }, 6],
  ])("%s at %o", (latex, scope, expected) => {
    expect(evaluate(latex, scope)).toBeCloseTo(expected);
  });

  test("defines a name and a function", () => {
    expect(
      parser.parse({ type: "assignment", lhs: "\\hat{e}_{r}", rhs: "1" }),
    ).toHaveProperty("name", "e$hat_r");
    const f = parser.parse({
      type: "assignment",
      lhs: "\\vec{r}\\left(t\\right)",
      rhs: "2t",
    });
    expect(f).toHaveProperty("name", "r$vec");
    expect((f.evaluate() as (t: number) => number)(3)).toBe(6);
  });

  test("is an item function's parameter", () => {
    const node = parser.parse({
      type: "function",
      params: ["\\hat{u}"],
      rhs: "2\\hat{u}",
    });
    expect((node.evaluate() as (u: number) => number)(3)).toBe(6);
  });

  test("is a derivative's variable", () => {
    expect(
      nodeText(parser.parse("\\frac{\\partial\\hat{u}^3}{\\partial\\hat{u}}")),
    ).toBe("diff($$f(u$0) = u$0 ^ (3), u$hat)");
  });
});

describe("errors", () => {
  const ONE_LETTER =
    "\\hat goes over one letter. Type the letter, then hat: ehat.";
  const NO_LETTER =
    "\\hat needs a letter under it. Type the letter, then hat: ehat.";
  test.each([
    ["\\hat{}", NO_LETTER],
    ["x+\\hat", NO_LETTER],
    [
      "\\vec{\\placeholder{}}",
      "\\vec needs a letter under it. Type the letter, then vec: evec.",
    ],
    [
      "\\vec{ex}",
      "\\vec goes over one letter. Type the letter, then vec: evec.",
    ],
    ["\\hat{2}", ONE_LETTER],
    ["\\hat{\\vec{v}}", ONE_LETTER],
    ["\\hat{e_{r}x}", ONE_LETTER],
  ])("%s", (latex, message) => {
    expectDecoratedNameError(parseError(latex), message);
  });

  const BOLD =
    "Bold names aren't supported. For a vector, type the letter, then vec: vvec.";
  const DERIVATIVE =
    "isn't supported. Give the derivative its own name, like v.";
  const ACCENT =
    "isn't supported. Type the letter, then hat, vec, bar or tilde: ehat.";
  test.each([
    ["\\mathbf{w}", BOLD],
    ["\\bm{w}", BOLD],
    ["\\boldsymbol{w}", BOLD],
    ["\\bold{w}", BOLD],
    ["{\\bf w}", BOLD],
    ["\\textbf{w}", BOLD],
    ["\\hat{\\mathbf{i}}", BOLD],
    ["\\dot{x}", `\\dot ${DERIVATIVE}`],
    ["\\ddot{x}", `\\ddot ${DERIVATIVE}`],
    ["\\overline{x}", `\\overline ${ACCENT}`],
    ["\\overrightarrow{x}", `\\overrightarrow ${ACCENT}`],
    ["\\widehat{x}", `\\widehat ${ACCENT}`],
    ["\\widetilde{x}", `\\widetilde ${ACCENT}`],
    ["\\check{x}", `\\check ${ACCENT}`],
    ["\\breve{x}", `\\breve ${ACCENT}`],
    ["\\acute{x}", `\\acute ${ACCENT}`],
    ["\\grave{x}", `\\grave ${ACCENT}`],
    ["\\mathbb{R}", "\\mathbb isn't supported."],
    ["\\sum_{n=1}^{3}n", "\\sum isn't supported."],
    ["\\prod_{n=1}^{3}n", "\\prod isn't supported."],
    ["\\int_0^1x", "\\int isn't supported."],
    ["\\iint x", "\\iint isn't supported."],
    ["\\iiint x", "\\iiint isn't supported."],
    ["\\oint x", "\\oint isn't supported."],
  ])("%s", (latex, message) => {
    expectDecoratedNameError(parseError(latex), message);
  });

  test.each([
    [String.raw`\begin{cases}1 & x<0\\bar & x>0\end{cases}`, "bar"],
    [String.raw`\begin{cases}1 & x<0\\dot & x>0\end{cases}`, "dot"],
    [String.raw`\begin{cases}1 & x<0\\\bar{e} & x>0\end{cases}`, "e$bar"],
  ])("a row's \\\\ doesn't start a command: %s", (latex, name) => {
    expect(parser.parse(latex).dependencies).toContain(name);
  });

  test("a left side names the problem", () => {
    const err = parseError({ type: "assignment", lhs: "\\hat{ex}", rhs: "1" });
    invariant(err instanceof DetailedAssignmentError);
    expect(err.lhs?.message).toBe(ONE_LETTER);
  });

  test("an item function's parameter has its own error", () => {
    const err = parseError({
      type: "function",
      params: ["t", "\\hat{ex}"],
      rhs: "t",
    });
    invariant(err instanceof DetailedAssignmentError);
    invariant(err.lhs instanceof ParameterErrors);
    expect(Object.keys(err.lhs.paramErrors)).toEqual(["1"]);
    expectDecoratedNameError(err.lhs.paramErrors[1], ONE_LETTER);
  });
});
