import { describe, test, expect, it } from "vitest";
import invariant from "tiny-invariant";
import math from "@math3d/custom-mathjs";
import { Parseable } from "./interfaces";
import { DetailedAssignmentError } from "./MathJsParser";
import nodeText from "./nodeText";
import { latexParser as parser } from "./parsers";
import { ParameterErrors } from "./rules";

/** An item function as stored. */
const itemFunction = (params: string[], rhs: string) => ({
  type: "function" as const,
  params,
  rhs,
});

/** `"f\left(x\right)=x^2"` as a stored definition. */
const definition = (text: string) => {
  const [lhs, ...rhs] = text.split("=");
  return { type: "assignment" as const, lhs, rhs: rhs.join("=") };
};

/** The error parsing `parseable` throws, checked to be an `Err`. */
const getParseError = (parseable: Parseable, Err = DetailedAssignmentError) => {
  try {
    parser.parse(parseable);
  } catch (err) {
    if (!(err instanceof Err)) {
      throw new Error(`Expected an instanceof ${Err.name}`, { cause: err });
    }
    return err;
  }
  throw new Error("Expected parser.parse to throw.");
};

/** The error `cb` throws. */
const getError = (cb: () => void) => {
  try {
    cb();
  } catch (e) {
    if (!(e instanceof Error)) {
      throw new Error("Expected an error.", { cause: e });
    }
    return e;
  }
  throw new Error("Expected a throw.");
};

describe("preprocesser fraction conversion", () => {
  test("converts zero fractions correctly", () => {
    const input = "a + b";
    const expected = "a + b";
    expect(parser.preprocess(input)).toBe(expected);
  });

  test("converts a single fraction correctly", () => {
    const input = "1 + \\frac{1 + \\cos{x}}{1 - \\cos{x}}";
    const expected = "1 + divide(1 + cos(x), 1 - cos(x))";
    expect(parser.preprocess(input)).toBe(expected);
  });

  test("converts multiple fractions correctly", () => {
    const input = "x + \\frac{a + \\frac{b + c}{d - e}}{f + g}";
    const expected = "x + divide(a + divide(b + c, d - e), f + g)";
    expect(parser.preprocess(input)).toBe(expected);
  });

  test("Converts numeric fractions without braces", () => {
    const input = "x + \\frac123 \\frac456 \\fracabc";
    const expected = "x + divide(1, 2)3 divide(4, 5)6 fracabc";
    expect(parser.preprocess(input)).toBe(expected);
  });
});

describe("a name next to a fraction or an upright name multiplies it", () => {
  test.each([
    ["x\\frac{1}{2}", { x: 3 }, 1.5],
    ["\\operatorname{vel}\\frac{1}{2}", { vel: 3 }, 1.5],
    ["x\\operatorname{vel}", { x: 2, vel: 3 }, 6],
    ["\\operatorname{vel}x", { x: 2, vel: 3 }, 6],
    ["x_{12}\\operatorname{vel}", { x_12: 2, vel: 3 }, 6],
    ["v\\operatorname{w}", { v: 2, w: 3 }, 6],
  ])("%s at %o", (latex, scope, expected) => {
    expect(
      parser.parse(latex).evaluate(new Map(Object.entries(scope))),
    ).toBeCloseTo(expected);
  });

  test("a fraction after a name groups like any other factor", () => {
    const scope = new Map(Object.entries({ x: 2 }));
    expect(parser.parse("1/x\\frac{\\pi}{1}").evaluate(scope)).toBe(
      parser.parse("1/x\\pi").evaluate(scope),
    );
  });
});

test("Unbraced single-digit square roots", () => {
  const input = "x + \\sqrt23 + \\sqrt{y}";
  const expected = "x + sqrt(2)3 + sqrt(y)";
  expect(parser.preprocess(input)).toBe(expected);
  expect(parser.parse("\\sqrt2").evaluate()).toBeCloseTo(Math.SQRT2);
});

test("Unbracketed exponent conversion", () => {
  const input = "1 + 2^34 + 5^ab";
  const expected = "1 + 2^(3)4 + 5^(a)b";
  expect(parser.preprocess(input)).toBe(expected);
});

test("a dot after an exponent doesn't multiply", () => {
  const scope = new Map(Object.entries({ x: 2, y: 3 }));
  expect(() => parser.parse("x^2.y").evaluate(scope)).toThrow();
});

describe("a number after a negated group multiplies it", () => {
  test.each([
    ["-\\frac{1}{2}24", -12],
    ["-\\left(x\\right)3", -6],
    ["-\\frac{1}{2}7.5", -3.75],
    ["x--\\frac{1}{2}3", 3.5],
    ["\\left[1,-\\frac{1}{2}3\\right]", [1, -1.5]],
    ["x>0\\operatorname{and}-\\frac{1}{2}3<0", true],
    // Calls as MathLive writes them, with a space before the parenthesis.
    ["-\\cos\\left(t\\right)2", -2],
    ["-\\frac{1}{2}1e-3", -0.0005],
    // The implicit product binds tighter than `/`, as `1/\frac{1}{2}3` does.
    ["1/-\\frac{1}{2}3", -1 / 1.5],
    // Parentheses here would make it 3/(4x).
    ["-2\\left(1\\right)3/4x", -3],
  ])("%s", (latex, expected) => {
    const scope = new Map(Object.entries({ x: 2, t: 0 }));
    const value = parser.parse(latex).evaluate(scope);
    if (typeof expected === "number") {
      expect(value).toBeCloseTo(expected);
    } else {
      expect(value).toStrictEqual(expected);
    }
  });

  // Parentheses would change how mathjs reads what follows the number.
  test.each(["-\\frac{1}{2}3\\div4\\pi", "-\\left(x\\right)1.2.3"])(
    "%s is an error",
    (latex) => {
      expect(() => parser.parse(latex)).toThrow(/Unexpected part/);
    },
  );
});

test("brackect conversion", () => {
  const input = String.raw`1 + \left\lbrack\left\lbrack1,2\right\rbrack,\left\lbrack3,4\right\rbrack\right\rbrack`;
  const expected = "1 + [[1,2],[3,4]]";
  expect(parser.preprocess(input)).toBe(expected);
});

describe("subscript conversion", () => {
  test("does nothing to single character subscripts", () => {
    const input = "x_1 + x_2";
    const expected = "x_1 + x_2";
    expect(parser.preprocess(input)).toBe(expected);
  });

  test("converts multi-character subscripts", () => {
    const input = "x_{12foo} + y_{bar123}";
    const expected = "x_12foo + y_bar123";
    expect(parser.preprocess(input)).toBe(expected);
  });

  test("converts nested subscripts", () => {
    const input = "x_{12foo_{bar123_{evenlower}}}";
    const expected = "x_12foo_bar123_evenlower";
    expect(parser.preprocess(input)).toBe(expected);
  });

  test.each([
    ["v_{\\theta}", "v_theta"],
    ["v_{theta}", "v_theta"],
    ["v_{\\theta x}", "v_thetax"],
    ["v_{\\theta\\operatorname{max}}", "v_thetamax"],
    ["t_{\\operatorname{\\mathrm{max}}}", "t_max"],
    ["v_{\\alpha_{\\beta}}", "v_alpha_beta"],
    ["v_{x_{1}\\ }", "v_x_1"],
    ["v_{\\hat{e}}", "v_e$hat"],
    ["\\hat{e}_{\\theta}", "e$hat_theta"],
    ["v_{\\tan}", "v_tan"],
    ["x_{valueOf}", "x_valueOf"],
    ["c_{\\cos t}", "c_cost"],
    ["v_{x\\ }", "v_x"],
    ["v_{+}", "v_$plus"],
    ["v_{-}", "v_$minus"],
  ])("a subscript joins the name: %s is %s", (latex, name) => {
    expect(parser.parse(latex).dependencies).toEqual(new Set([name]));
    expect(
      parser.parse({ type: "assignment", lhs: latex, rhs: "1" }),
    ).toHaveProperty("name", name);
  });

  test("a sign and its spelled-out name are two names", () => {
    const scope = new Map(Object.entries({ v_$plus: 2, v_plus: 3 }));
    expect(parser.parse("v_{+}").evaluate(scope)).toBe(2);
    expect(parser.parse("v_{plus}").evaluate(scope)).toBe(3);
  });

  test("a subscript after a function command keeps its name", () => {
    expect(parser.preprocess("\\operatorname{rescale}_z")).toBe("rescale_z");
  });

  const LEAVE = "Delete it, then press → to leave the subscript.";
  test.each([
    ["x_{1+x_2}", `"+" can't go in a subscript here. ${LEAVE}`],
    ["m_{s-0.05}", `"−" can't go in a subscript here. ${LEAVE}`],
    ["p_{1,p_2}", `"," can't go in a subscript. ${LEAVE}`],
    ["r_{1\\left(t\\right)}", `"(" can't go in a subscript. ${LEAVE}`],
    [
      "x_{\\left\\lbrack a\\right\\rbrack}",
      `"[" can't go in a subscript. ${LEAVE}`,
    ],
    [
      "x_{\\left\\lbrace a\\right\\rbrace}",
      `"{" can't go in a subscript. ${LEAVE}`,
    ],
    ["x_{2^2}", `"^" can't go in a subscript. ${LEAVE}`],
    ["a_{n\\div2}", `"÷" can't go in a subscript. ${LEAVE}`],
    ["a_{3\\cdot y}", `"·" can't go in a subscript. ${LEAVE}`],
    ["v_{\\frac{x}{2}}", `A fraction can't go in a subscript. ${LEAVE}`],
    ["a_{n\\le1}", `"≤" can't go in a subscript. ${LEAVE}`],
    ["x_{a_{b}c}", "A nested subscript must come last in its subscript."],
    [
      "a_{\\operatorname{b_{c}}d}",
      "A nested subscript must come last in its subscript.",
    ],
    ["a_{b{+}}", `"+" can't go in a subscript here. ${LEAVE}`],
    ["x_{\\text{otherwise}}", `This can't go in a subscript. ${LEAVE}`],
    ["x_{\\ }", "Fill in the subscript, or delete it."],
    ["v_{}", "Fill in the subscript, or delete it."],
    ["v_{\\placeholder{}}", "Fill in the subscript, or delete it."],
  ])("%s errors", (latex, message) => {
    expect(() => parser.parse(latex)).toThrow(message);
  });

  test("a subscript error shows on a left side and on its parameter", () => {
    const message = `"+" can't go in a subscript here. ${LEAVE}`;
    const lhsError = getParseError(definition("v_{1+x}=1"));
    expect(lhsError.lhs?.message).toBe(message);
    const paramError = getParseError(itemFunction(["u_{1+x}", "v"], "u"));
    invariant(paramError.lhs instanceof ParameterErrors);
    expect(paramError.lhs.paramErrors[0]?.message).toBe(message);
  });

  test.each([
    ["a_12x", { a_1: 2, x: 3 }, 12],
    ["x_{12}y", { x_12: 2, y: 3 }, 6],
    ["v_{\\theta}2", { v_theta: 2 }, 4],
    ["v_theta", { v_t: 2, heta: 3 }, 6],
  ])(
    "a letter or digit after a subscript multiplies: %s",
    (latex, scope, expected) => {
      expect(parser.parse(latex).evaluate(new Map(Object.entries(scope)))).toBe(
        expected,
      );
    },
  );
});

describe("operatorname conversion", () => {
  test("operatorname and mathrm are removed", () => {
    const input =
      "1 + \\operatorname{sin}(1+\\operatorname{\\mathrm{woof}}(x)) + y";
    const expected = "1 + sin(1+woof(x)) + y";
    expect(parser.preprocess(input)).toBe(expected);
  });

  test("operatorname inside a subscript leaves one identifier", () => {
    expect(parser.preprocess("t_{\\operatorname{max}}")).toBe("t_max");
    expect(parser.preprocess("t_{a\\operatorname{max}}")).toBe("t_amax");
    expect(parser.preprocess("t_\\operatorname{max}")).toBe("t_max");
  });
});

describe("backslash removal", () => {
  test("backslashes are removed", () => {
    const input = "1 + 3\\sin{\\pi x}";
    const expected = "1 + 3 sin( pi x)";
    expect(parser.preprocess(input)).toBe(expected);
  });
});

describe("Parsing assignments and function assignments", () => {
  const assertErrorMatches = (err?: Error, matcher?: RegExp) => {
    if (matcher instanceof RegExp) {
      expect(err).toBeInstanceOf(Error);
      invariant(err);
      expect(err.message).toMatch(matcher);
    } else {
      expect(err).toBeUndefined();
    }
  };

  it("parses { lhs, rhs } variable assignments", () => {
    const node = parser.parse({
      lhs: "a",
      rhs: "1+2",
      type: "assignment",
    });
    const evaluated = node.evaluate();
    expect(evaluated).toBe(3);
  });

  it("parses { lhs, rhs } function assignments", () => {
    const node = parser.parse({
      lhs: String.raw`f\left(x,y,z\right)`,
      rhs: String.raw`x\cdot y\cdot z`,
      type: "assignment",
    });
    const evaluated = node.evaluate();
    invariant(typeof evaluated === "function");
    expect(evaluated(2, 3, 4)).toBe(24);
    expect(evaluated.length).toBe(3);
  });

  it("parses an item function", () => {
    const node = parser.parse(
      itemFunction(["x", "y", "z"], String.raw`x\cdot y\cdot z`),
    );
    expect(node).not.toHaveProperty("name");
    const evaluated = node.evaluate();
    invariant(typeof evaluated === "function");

    expect(evaluated(2, 3, 4)).toBe(24);
    expect(evaluated.length).toBe(3);
  });

  it.each([
    {
      lhs: String.raw`f\left(x+\right)`,
      rhs: "1",
      expected: {
        lhsErr: /Some parameter names are invalid/,
        rhsErr: undefined,
      },
    },
    {
      lhs: String.raw`f\left(x+\right)`,
      rhs: "1+",
      expected: {
        lhsErr: /Some parameter names are in/,
        rhsErr: /Unexpected end of expression/,
      },
    },
    {
      lhs: String.raw`f\left(x\right)`,
      rhs: "1+",
      expected: {
        lhsErr: undefined,
        rhsErr: /Unexpected end of expression/,
      },
    },
    {
      lhs: String.raw`f+\left(x\right)`,
      rhs: "1",
      expected: {
        lhsErr: /Invalid left-hand side./,
        rhsErr: undefined,
      },
    },
    {
      lhs: String.raw`f\left(x,x,y\right)`,
      rhs: "1",
      expected: {
        lhsErr: /Parameter names must be unique/,
        rhsErr: undefined,
      },
    },
    {
      /**
       * Duplicate parameter detection should be whitespace-insensitive
       */
      lhs: String.raw`f\left(x,x\ ,y\right)`,
      rhs: "1",
      expected: {
        lhsErr: /Parameter names must be unique/,
        rhsErr: undefined,
      },
    },
    {
      lhs: "x!",
      rhs: "1",
      expected: {
        lhsErr: /Invalid left-hand side/,
        rhsErr: undefined,
      },
    },
    {
      // A name only a tree rule rejects.
      lhs: "\\partial",
      rhs: "1",
      expected: {
        lhsErr: /Invalid left-hand side/,
        rhsErr: undefined,
      },
    },
    {
      // An error from a tree rule, not from mathjs's parse.
      lhs: "q",
      rhs: "\\sin^2x",
      expected: {
        lhsErr: undefined,
        rhsErr: /Write sin\^2/,
      },
    },
  ])(
    "Associates parse asiggnment { lhs, rhs } errors with lhs or rhs",
    ({ lhs, rhs, expected }) => {
      const err = getParseError({ lhs, rhs, type: "assignment" });
      assertErrorMatches(err.lhs, expected.lhsErr);
      assertErrorMatches(err.rhs, expected.rhsErr);
    },
  );

  it("reports a function's errors by side", () => {
    const err = getParseError(itemFunction(["x+"], "1+"));
    assertErrorMatches(err.lhs, /Some parameter names are invalid/);
    assertErrorMatches(err.rhs, /Unexpected end of expression/);
  });

  it("lets an item function's body read a $ parameter", () => {
    const node = parser.parse(itemFunction(["x", "y", "\\$z"], "\\$z+x"));
    const f = node.evaluate();
    invariant(typeof f === "function");
    expect(f(1, 2, 10)).toBe(11);
  });

  describe("text a user wrote", () => {
    const DEFINITION = /this field can't define a name/;
    const NOT_DEFINABLE = /Variable names may not start with \$/;
    const INVALID_LHS = /Invalid left-hand side/;
    const BUILTIN = /is a built-in function/;

    it.each([
      { expr: String.raw`v\left[1\right]=5`, remove: "\\(v[1]\\) =" },
      { expr: String.raw`g\left(x\right)=x^2`, remove: "\\(g(x)\\) =" },
      { expr: String.raw`f\left(t=0\right)`, remove: "\\(t\\) =" },
    ])(
      "rejects the definition in the value $expr, naming $remove",
      ({ expr, remove }) => {
        expect(() => parser.parse(expr)).toThrow(
          `Remove "${remove}": this field can't define a name.`,
        );
      },
    );

    it("accepts a comparison", () => {
      expect(parser.parse("a==b").dependencies).toEqual(new Set(["a", "b"]));
    });

    it("rejects a definition in an item function's body", () => {
      const err = getParseError(itemFunction(["x"], "z=x^2"));
      assertErrorMatches(err.rhs, DEFINITION);
    });

    it("rejects a definition on either side of a definition", () => {
      const err = getParseError({
        type: "assignment",
        lhs: "a=c",
        rhs: "b=3",
      });
      assertErrorMatches(err.lhs, INVALID_LHS);
      assertErrorMatches(err.rhs, DEFINITION);
    });

    it.each([
      { lhs: "a.b", why: "names a property" },
      { lhs: "c?b:q", why: "puts the name in a branch" },
    ])("rejects the left side $lhs, which $why", ({ lhs }) => {
      const err = getParseError({ type: "assignment", lhs, rhs: "1" });
      assertErrorMatches(err.lhs, INVALID_LHS);
    });

    it("rejects non-ASCII text, naming each character once", () => {
      expect(() => parser.parse("γ+θ+γ")).toThrow(
        'Math can\'t contain "γ", "θ".',
      );
    });

    it("names the non-ASCII character in a parameter, not a generic left-side error", () => {
      const err = getParseError(itemFunction(["θ"], "0"));
      invariant(err.lhs instanceof ParameterErrors);
      assertErrorMatches(err.lhs.paramErrors[0], /Math can't contain "θ"/);
    });

    it("rejects a right side that is more than one expression", () => {
      const err = getParseError({ type: "assignment", lhs: "q", rhs: "1;2" });
      assertErrorMatches(err.rhs, /Invalid right-hand side/);
    });

    it("rejects item function parameters that spill into the body", () => {
      const err = getParseError(itemFunction(["x", "y)=h(y"], "0"));
      invariant(err.lhs instanceof ParameterErrors);
      assertErrorMatches(err.lhs.paramErrors[1], /The "\)" after "y"/);
    });

    it("rejects a definition as an array's item", () => {
      const parse = () =>
        parser.parse({
          type: "array",
          items: [{ type: "assignment", lhs: "a", rhs: "1" }, "a+1"],
        });
      expect(parse).toThrow(
        expect.objectContaining({
          errors: [
            expect.objectContaining({
              message: expect.stringMatching(DEFINITION),
            }),
            undefined,
          ],
        }),
      );
    });

    it.each(["\\$z", "g\\left(\\$x\\right)"])(
      "rejects a definition whose left side is %s",
      (lhs) => {
        const err = getParseError({ type: "assignment", lhs, rhs: "3" });
        assertErrorMatches(err.lhs, NOT_DEFINABLE);
      },
    );

    it.each([
      { lhs: "\\sin", name: "sin" },
      { lhs: "\\operatorname{unitT}\\left(t\\right)", name: "unitT" },
    ])("rejects a definition of the built-in $name", ({ lhs, name }) => {
      const err = getParseError({ type: "assignment", lhs, rhs: "1" });
      expect(err.lhs?.message).toBe(
        `\\(\\operatorname{${name}}\\) is a built-in function; choose another name.`,
      );
    });

    it("rejects a parameter named after a built-in", () => {
      const err = getParseError({
        type: "assignment",
        lhs: "f\\left(x,\\min\\right)",
        rhs: "x",
      });
      assertErrorMatches(err.lhs, BUILTIN);
    });

    it("rejects an item function's parameter named after a built-in, on that parameter", () => {
      const err = getParseError(itemFunction(["\\sec", "y", "\\min"], "y"));
      invariant(err.lhs instanceof ParameterErrors);
      expect(Object.keys(err.lhs.paramErrors)).toEqual(["0", "2"]);
      assertErrorMatches(err.lhs.paramErrors[2], BUILTIN);
    });

    it("accepts a definition named after a function only syntax calls", () => {
      const node = parser.parse({ type: "assignment", lhs: "range", rhs: "2" });
      expect(node.name).toBe("range");
    });

    it("accepts a definition of a built-in constant", () => {
      expect(
        parser.parse({ type: "assignment", lhs: "e", rhs: "2" }).name,
      ).toBe("e");
    });

    it("accepts a $$ name the app wrote on the left, but not one on the right", () => {
      const bound = {
        type: "assignment" as const,
        lhs: "$$z",
        appWritten: "lhs" as const,
      };
      expect(parser.parse({ ...bound, rhs: "5" }).name).toBe("$$z");
      const err = getParseError({ ...bound, rhs: "$$q" });
      assertErrorMatches(err.lhs, undefined);
      assertErrorMatches(err.rhs, /Math can't start with "\$"/);
    });

    it("accepts $$ names in a definition the app wrote", () => {
      const node = parser.parse({
        type: "assignment",
        lhs: "z",
        rhs: "$$z",
        appWritten: "all",
      });
      expect(node.dependencies).toEqual(new Set(["$$z"]));
    });
  });

  it("Associates bad parameters with their indexes", () => {
    const err = getParseError({
      lhs: String.raw`f\left(x,y,w+,z,z\right)`,
      rhs: "1",
      type: "assignment",
    });
    invariant(err instanceof DetailedAssignmentError);
    invariant(err.lhs instanceof ParameterErrors);

    expect(Object.keys(err.lhs.paramErrors)).toEqual(["2", "3", "4"]);
    assertErrorMatches(
      err.lhs.paramErrors[2],
      /"w\+" is not a valid parameter name/,
    );
    assertErrorMatches(
      err.lhs.paramErrors[3],
      /Parameter names must be unique./,
    );
    assertErrorMatches(
      err.lhs.paramErrors[4],
      /Parameter names must be unique./,
    );
  });
});

describe("Parsing arrays", () => {
  it("returns an array", () => {
    const node = parser.parse({
      type: "array",
      items: ["1", "2", "3"],
    });
    expect(node.evaluate()).toEqual([1, 2, 3]);
  });

  it("parses arrays", () => {
    const node = parser.parse({
      type: "array",
      items: [
        "1+2",
        {
          type: "expr",
          expr: String.raw`\left[1,2,3\right]`,
        },
        itemFunction(["x"], "x^3"),
      ],
    });
    const evaluated = node.evaluate() as unknown[];
    expect(evaluated[0]).toBe(3);
    expect(evaluated[1]).toEqual([1, 2, 3]);
    const g = evaluated[2] as (x: number) => number;
    expect(g(3)).toBe(27);
  });

  it("Can validate and transform the overall array result", () => {
    const validate = ([a, b]: unknown[]) => {
      invariant(typeof a === "number" && typeof b === "number");
      if (a > b) {
        throw new Error("Shucks!");
      }
      return [a ** 2, b ** 2];
    };
    const node = parser.parse({ type: "array", items: ["1", "2"], validate });
    expect(node.evaluate()).toEqual([1, 4]);

    const shouldThrow = () =>
      parser.parse({ type: "array", items: ["2", "1"], validate }).evaluate();
    expect(shouldThrow).toThrow("Shucks!");
  });

  it("Records dependencies of all items", () => {
    const node = parser.parse({
      type: "array",
      items: ["a+b", "b+c", "c+d"],
    });
    expect(node.dependencies).toEqual(new Set(["a", "b", "c", "d"]));
  });

  it("Records parsing errors for individual items", () => {
    const error = getError(() =>
      parser.parse({
        type: "array",
        items: ["a", "b+", "c", "d+", "e"],
      }),
    );

    invariant(error instanceof AggregateError);
    expect(
      Object.values(error.errors).filter((e) => e !== undefined),
    ).toHaveLength(2);
    expect(error.errors[1].message).toMatch(/Unexpected end of expression/);
    expect(error.errors[3].message).toMatch(/Unexpected end of expression/);
  });

  it("Records eval errors for individual items", () => {
    const error = getError(() =>
      parser
        .parse({
          type: "array",
          items: ["1", "2", "x", "4", "y"],
        })
        .evaluate(),
    );
    invariant(error instanceof AggregateError);
    expect(
      Object.values(error.errors).filter((e) => e !== undefined),
    ).toHaveLength(2);
    expect(error.errors[2].message).toMatch(/Undefined symbol x/);
    expect(error.errors[4].message).toMatch(/Undefined symbol y/);
  });

  it("puts each undefined name on the items that use it", () => {
    const node = parser.parse({
      type: "array",
      items: ["a+b", "1", "b+c"],
    });
    const error = node.unmetError?.(["a", "b"]);
    invariant(error instanceof AggregateError);
    expect(error.errors.map((e) => e?.message)).toEqual([
      "Undefined symbols \\(a\\), \\(b\\)",
      undefined,
      "Undefined symbol \\(b\\)",
    ]);
  });
});

describe("returned node's MathNode.evaluate", () => {
  const { parse } = parser;

  it("includes arity (f.length) on results that are functions", () => {
    const f = parse(
      definition(String.raw`f\left(x,y,z\right)=x+y+z`),
    ).evaluate();
    const g = parse(definition(String.raw`g\left(w,x,y,z\right)=x`)).evaluate();
    const h = parse(definition("h=g")).evaluate(new Map(Object.entries({ g })));
    expect(f).toHaveLength(3);
    expect(g).toHaveLength(4);
    expect(h).toHaveLength(4);
  });

  it("Evaluates vectors/matrices to arrays", () => {
    const a = parse(String.raw`\left[1,2,3,4\right]`).evaluate();
    const b = parse(
      String.raw`\left[\left[1,2\right],\left[3,4\right]\right]`,
    ).evaluate();
    expect(a).toStrictEqual([1, 2, 3, 4]);
    expect(b).toStrictEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  it("Evaluates functions returning vectors/matrices to funcs returning arrays", () => {
    const f = parse(
      definition(String.raw`f\left(\right)=\left[1,2,3,4\right]`),
    ).evaluate() as CallableFunction;
    const g = parse(
      definition(
        String.raw`g\left(\right)=\left[\left[1,2\right],\left[3,4\right]\right]`,
      ),
    ).evaluate() as CallableFunction;
    expect(f()).toStrictEqual([1, 2, 3, 4]);
    expect(g()).toStrictEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  it("Simplifies each entry of a vector", () => {
    expect(parse(String.raw`\left[e^{I\pi},2\right]`).evaluate()).toStrictEqual(
      [-1, 2],
    );
  });

  it.each([
    { from: "an array", v: [1, 2, 3] },
    { from: "a matrix", v: math.matrix([1, 2, 3]) },
  ])("Gives a function's vector result from $from as a new array", ({ v }) => {
    const f = parse(definition(String.raw`f\left(\right)=v`)).evaluate(
      new Map([["v", v]]),
    ) as CallableFunction;
    expect(f()).toStrictEqual([1, 2, 3]);
    expect(f()).not.toBe(v.valueOf());
  });

  it("Drops negligible imaginary parts, whatever their sign", () => {
    expect(parse("e^{I\\pi}").evaluate()).toBe(-1);
    expect(parse("e^{-I\\pi}").evaluate()).toBe(-1);
  });

  it("Keeps non-negligible imaginary parts, whatever their sign", () => {
    expect(parse("\\sqrt{-4}").evaluate()).toMatchObject({ im: 2 });
    expect(parse("-\\sqrt{-4}").evaluate()).toMatchObject({ im: -2 });
  });

  it.each([
    { expr: "0x+1", name: "x" },
    { expr: "0b+1", name: "b" },
    { expr: "0o+1", name: "o" },
    { expr: "1+2\\cdot0x", name: "x" },
  ])("reads $expr with 0 times a variable", ({ expr, name }) => {
    expect(parse(expr).evaluate(new Map([[name, 7]]))).toBe(1);
  });

  it.each([
    { expr: "a0x", name: "a0x" },
    { expr: "a_{0x}", name: "a_0x" },
    { expr: "a_{10x}", name: "a_10x" },
  ])("leaves a 0 inside a name alone: $expr", ({ expr, name }) => {
    expect(parse(expr).evaluate(new Map([[name, 3]]))).toBe(3);
  });

  it("Divides by the ÷ sign", () => {
    expect(parse("6\\div3").evaluate()).toBe(2);
  });

  it("Calls functions spelled as LaTeX operators", () => {
    expect(parse("\\max\\left(1,5\\right)").evaluate()).toBe(5);
    const F = parse(
      definition(String.raw`F\left(x,y,z\right)=\left[-y,x,0\right]`),
    ).evaluate();
    const curl = parse("\\operatorname{curl}\\left(F,1,2,3\\right)").evaluate(
      new Map([["F", F]]),
    ) as number[];
    curl.forEach((c, i) => expect(c).toBeCloseTo([0, 0, 2][i]));
  });

  it("Functions that throw errors hint at their origin", () => {
    const nodeF = parse(
      definition(String.raw`f\left(x\right)=2^{\left[1,2,3\right]}`),
    );
    const f = nodeF.evaluate() as (x: number) => unknown;
    expect(() => f(1)).toThrow(
      /Error evaluating \\\(f\\\): Unexpected type of argument in function pow/,
    );

    const nodeG = parse(definition("g=f"));
    const g = nodeG.evaluate(new Map([["f", f]])) as (x: number) => unknown;
    expect(() => g(1)).toThrow(
      /Error evaluating \\\(f\\\): Unexpected type of argument in function pow/,
    );
  });

  it("An item function's error names the function that failed, if it has a name", () => {
    const f = parse(
      definition(String.raw`f\left(x\right)=2^{\left[1,2,3\right]}`),
    ).evaluate();
    const calls = parse(
      itemFunction(["t"], String.raw`f\left(t\right)`),
    ).evaluate(new Map([["f", f]])) as (t: number) => unknown;
    expect(() => calls(1)).toThrow(
      /^Error evaluating \\\(f\\\): Unexpected type of argument in function pow/,
    );

    const own = parse(
      itemFunction(["t"], String.raw`2^{\left[1,2,t\right]}`),
    ).evaluate() as (t: number) => unknown;
    expect(() => own(1)).toThrow(
      /^Unexpected type of argument in function pow/,
    );
  });
});

describe("parsing derivatives", () => {
  const { parse } = parser;
  test.each([
    "\\frac{\\differentialD x^3}{\\differentialD x}",
    "\\frac{\\partial x^3}{\\partial x}",
  ])("simple derivative", (expr) => {
    const node = parse(expr);
    expect(nodeText(node)).toBe("diff($$f(x$0) = x$0 ^ (3), x)");
  });

  test("top with parens", () => {
    const node = parse(
      String.raw`\frac{\differentialD\left(x^3\right)}{\differentialD x}`,
    );
    expect(nodeText(node)).toBe("diff($$f(x$0) = x$0 ^ (3), x)");
  });

  test.each([
    {
      varname: "x",
      expected: "diff($$f(x$0) = f(x$0 + y, 3 x$0 + z), x)",
      expectedDeps: new Set(["diff", "f", "x", "y", "z"]),
    },
    {
      varname: "y",
      expected: "diff($$f(y$0) = f(x + y$0, 3 x + z), y)",
      expectedDeps: new Set(["diff", "f", "x", "y", "z"]),
    },
    {
      varname: "z",
      expected: "diff($$f(z$0) = f(x + y, 3 x + z$0), z)",
      expectedDeps: new Set(["diff", "f", "x", "y", "z"]),
    },
  ])("partial derivatives", ({ varname, expected, expectedDeps }) => {
    const node = parse(
      String.raw`\frac{\differentialD f\left(x+y,3x+z\right)}{\differentialD ${varname}}`,
    );
    expect(nodeText(node)).toBe(expected);
    expect(node.dependencies).toEqual(expectedDeps);
  });

  test("nested derivatives", () => {
    const nested = String.raw`\frac{\differentialD x^3}{\differentialD x}+2x^2`;
    const node = parse(
      String.raw`\frac{\differentialD\left(${nested}\right)}{\differentialD x}`,
    );
    expect(nodeText(node)).toBe(
      "diff($$f(x$0) = diff($$f(x$1) = x$1 ^ (3), x$0) + 2 x$0 ^ (2), x)",
    );
    expect(node.dependencies).toEqual(new Set(["diff", "x"]));
  });

  test("Expressions with bad differentialD throw error", () => {
    expect(() => {
      parse("differentialD+x");
    }).toThrow("Could not parse derivative");
  });
});

test("Small imaginary numbers are truncated", () => {
  const { parse } = parser;
  expect(parse("I^2").evaluate()).toBe(-1);
  expect(parse("1+1e-11I").evaluate()).toBe(1);
});

describe("calling a user function with a point", () => {
  const { parse } = parser;
  const scope = new Map<string, unknown>([["P", [1, 2, 3]]]);
  [
    String.raw`T\left(x,y,z\right)=\left[x,y,z^2\right]`,
    String.raw`g\left(P\right)=P\left[1\right]+P\left[2\right]`,
    String.raw`F\left(x,y,z\right)=\left[-y,x,z\right]`,
    String.raw`k\left(t\right)=T\left(\left[t,2t,3t\right]\right)`,
    "A=T",
    "B=arctan",
    String.raw`J=diff\left(T\right)`,
  ].forEach((expr) => {
    const node = parse(definition(expr));
    invariant(node.name !== undefined);
    scope.set(node.name, node.evaluate(scope));
  });
  const evaluate = (expr: string) => parse(expr).evaluate(scope);

  it.each([
    { from: "an array", expr: String.raw`T\left(P\right)` },
    {
      from: "a Matrix literal",
      expr: String.raw`T\left(\left[1,2,3\right]\right)`,
    },
    { from: "a function body", expr: String.raw`k\left(1\right)` },
    { from: "an alias", expr: String.raw`A\left(P\right)` },
  ])("spreads a point into T's parameters from $from", ({ expr }) => {
    expect(evaluate(expr)).toEqual([1, 2, 9]);
  });

  it("passes the point whole to a one-parameter function", () => {
    expect(evaluate(String.raw`g\left(P\right)`)).toBe(3);
  });

  it.each([
    [
      String.raw`B\left(\left[1,1\right]\right)`,
      "Function 'atan' doesn't apply to matrices",
    ],
    [String.raw`atan2\left(P\right)`, "Too few arguments in function atan2"],
  ])("leaves builtins and their aliases alone: %s", (expr, message) => {
    expect(() => evaluate(expr)).toThrow(message);
  });

  it.each([
    [
      String.raw`T\left(\left[1,2\right]\right)`,
      "Error evaluating \\(T\\): \\(T(x, y, z)\\) needs 3 inputs, but got a vector with 2 components.",
    ],
    [
      String.raw`T\left(\left[\left[1,2,3\right],\left[4,5,6\right]\right]\right)`,
      "Error evaluating \\(T\\): \\(T(x, y, z)\\) needs 3 inputs, but got a 2×3 matrix.",
    ],
    [
      String.raw`T\left(1,2\right)`,
      "Error evaluating \\(T\\): \\(T(x, y, z)\\) needs 3 inputs, or one point \\([x, y, z]\\), but got 2.",
    ],
    [
      String.raw`g\left(1,2,3\right)`,
      "Error evaluating \\(g\\): \\(g(P)\\) needs 1 input, but got 3.",
    ],
  ])("%s says what the function needs", (expr, message) => {
    expect(() => evaluate(expr)).toThrow(message);
  });

  it.each([
    [String.raw`diff\left(T,P\right)`, String.raw`diff\left(T,1,2,3\right)`],
    [String.raw`J\left(P\right)`, String.raw`diff\left(T,1,2,3\right)`],
    [
      String.raw`diff\left(diff\left(T\right),P\right)`,
      String.raw`diff\left(diff\left(T\right),1,2,3\right)`,
    ],
    [String.raw`div\left(F,P\right)`, String.raw`div\left(F,1,2,3\right)`],
    [String.raw`curl\left(F,P\right)`, String.raw`curl\left(F,1,2,3\right)`],
  ])("%s equals %s", (pointForm, coordinateForm) => {
    expect(evaluate(pointForm)).toEqual(evaluate(coordinateForm));
  });

  it.each([
    [
      String.raw`diff\left(T,\left[1,2\right]\right)`,
      "\\(T(x, y, z)\\) needs 3 inputs, but got a vector with 2 components",
    ],
    [
      String.raw`curl\left(F,\left[1,2\right]\right)`,
      "curl(F, x, y, z) needs 3 coordinates",
    ],
  ])("%s rejects a point of the wrong length", (expr, message) => {
    expect(() => evaluate(expr)).toThrow(message);
  });

  it("leaves diff alone when it takes no user function", () => {
    expect(
      evaluate(String.raw`diff\left(norm,\left[3,4\right]\right)`),
    ).toBeCloseTo(1.4);
    const leibniz = parser
      .parse(String.raw`\frac{\partial\left(2x\right)}{\partial x}`)
      .evaluate(new Map([["x", [1, 2]]])) as number[];
    expect(leibniz).toHaveLength(2);
    leibniz.forEach((v) => expect(v).toBeCloseTo(2));
  });
});

describe("map with a user function", () => {
  const { parse } = parser;
  const scope = new Map<string, unknown>([["P", [1, 2, 3]]]);
  [
    String.raw`d\left(x\right)=2x`,
    String.raw`s\left(a,b\right)=a+b`,
    String.raw`w\left(v,j\right)=j`,
    String.raw`t\left(a,b,j\right)=j`,
    String.raw`u\left(v,j,A\right)=A`,
    String.raw`p\left(k\right)=\left[k,0\right]`,
  ].forEach((expr) => {
    const node = parse(definition(expr));
    invariant(node.name !== undefined);
    scope.set(node.name, node.evaluate(scope));
  });
  const evaluate = (expr: string) => parse(expr).evaluate(scope);

  it.each([
    { expr: String.raw`map\left(1:3,d\right)`, expected: [2, 4, 6] },
    { expr: String.raw`map\left(1:2,3:4,s\right)`, expected: [4, 6] },
  ])(
    "passes a function with one parameter per collection only the values: $expr",
    ({ expr, expected }) => {
      expect(evaluate(expr)).toEqual(expected);
    },
  );

  it.each([
    String.raw`map\left(1:2,w\right)`,
    String.raw`map\left(1:2,3:4,t\right)`,
  ])("passes the index after the values, counting from 1: %s", (expr) => {
    expect(evaluate(expr)).toEqual([[1], [2]]);
  });

  it("passes the collection after the index", () => {
    expect(evaluate(String.raw`map\left(1:2,u\right)`)).toEqual([
      [1, 2],
      [1, 2],
    ]);
  });

  it("rejects a function with fewer parameters than collections", () => {
    expect(() => evaluate(String.raw`map\left(1:2,3:4,d\right)`)).toThrow(
      "\\(d(x)\\) needs 1 input, but got 2",
    );
  });

  it.each([String.raw`map\left(1:3,p\right)`, String.raw`map\left(P,p\right)`])(
    "sizes a list of points as points × coordinates: %s",
    (expr) => {
      expect(evaluate(String.raw`size\left(${expr}\right)`)).toEqual([3, 2]);
    },
  );
});

describe("a function call in place of a variable keeps its meaning", () => {
  const scope = new Map<string, unknown>(
    Object.entries({
      r_y: (t: number) => 2 * t,
      r_z: (t: number) => 2 * t,
      y: 3,
      z: 5,
    }),
  );
  const evaluate = (expr: string) => parser.parse(expr).evaluate(scope);

  it.each([
    { expr: "5\\operatorname{r}_z\\left(z\\right)", expected: 5 * 10 },
    {
      expr: "\\pi\\operatorname{r}_z\\left(z\\right)",
      expected: Math.PI * 10,
    },
    {
      expr: "r_y\\left(y\\right)^{r_z\\left(z\\right)}",
      expected: 6 ** 10,
    },
    { expr: "\\frac{r_z\\left(z\\right)}{2}", expected: 10 / 2 },
  ])("$expr", ({ expr, expected }) => {
    expect(evaluate(expr)).toBe(expected);
  });
});

describe("a power of a negative number", () => {
  const scope = new Map<string, unknown>([
    ["x", -8],
    ["a", 1 / 3],
    ["n", 3],
  ]);
  const evaluate = (expr: string) =>
    math.format(parser.parse(expr).evaluate(scope), 6);

  it.each([
    { expr: "x^{\\frac{1}{3}}", expected: "-2" },
    { expr: "x^{-\\frac{1}{3}}", expected: "-0.5" },
    {
      expr: "\\operatorname{pow}\\left(x,\\frac{1}{3}\\right)",
      expected: "-2",
    },
    { expr: "x^{a}", expected: "-2" },
    { expr: "x^{\\frac{1}{n}}", expected: "-2" },
  ])(
    "takes the real root however an odd-denominator exponent is written: $expr",
    ({ expr, expected }) => {
      expect(evaluate(expr)).toBe(expected);
    },
  );
});

describe("the Heaviside step", () => {
  test.each([
    // As the math field writes it.
    ["\\theta_{H}\\left(x-1\\right)", { x: 0.5 }, 0],
    ["\\theta_H\\left(x-1\\right)", { x: 1 }, 0.5],
  ])("%s evaluates", (latex, scope, expected) => {
    expect(parser.parse(latex).evaluate(new Map(Object.entries(scope)))).toBe(
      expected,
    );
  });
});

describe("relation and logic commands", () => {
  const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

  test.each([
    ["x\\le1", "x <= 1"],
    ["x\\leq 1", "x <= 1"],
    ["x\\leqslant 1", "x <= 1"],
    ["x\\ge y", "x >= y"],
    ["x\\geq y", "x >= y"],
    ["x\\ne0", "x != 0"],
    ["x\\neq 0", "x != 0"],
    ["x\\lt1", "x < 1"],
    ["x\\gt1", "x > 1"],
    ["a\\land b", "a and b"],
    ["a\\lor b", "a or b"],
    ["\\neg a", "not a"],
    ["\\lnot a", "not a"],
  ])("%s preprocesses to %s", (latex, expected) => {
    expect(collapse(parser.preprocess(latex))).toBe(expected);
  });

  test("leaves commands that share a prefix alone", () => {
    expect(collapse(parser.preprocess("\\left(x\\right)\\le1"))).toBe(
      "(x) <= 1",
    );
    expect(collapse(parser.preprocess("x\\neq0\\land\\neg y"))).toBe(
      "x != 0 and not y",
    );
  });

  test.each([
    ["x\\le1", { x: 1 }, true],
    ["x\\ne0", { x: 0 }, false],
    ["x>0\\land y<1", { x: 1, y: 0 }, true],
    ["a\\lor b", { a: false, b: true }, true],
    ["x\\lt1", { x: 0.5 }, true],
    ["\\neg\\left(x\\gt1\\right)", { x: 0 }, true],
    ["x\\le0?1:2", { x: 0 }, 1],
    ["x\\le\\frac{1}{2}", { x: 0.5 }, true],
    ["x>0\\land\\frac{x}{2}<1", { x: 1 }, true],
    ["x\\le\\operatorname{abs}\\left(x\\right)", { x: -1 }, true],
    ["x^2==4", { x: 2 }, true],
    ["\\left(x+1\\right)==2", { x: 1 }, true],
    ["\\left(x+1\\right)!=2", { x: 1 }, false],
    // Upright words: MathLive writes \operatorname{or} or
    // \operatorname{\mathrm{or}}.
    ["x>y\\operatorname{or}y<1", { x: 0, y: 0 }, true],
    ["x>0\\operatorname{\\mathrm{and}}y<1", { x: 1, y: 0 }, true],
    ["\\operatorname{\\mathrm{not}}\\left(x>1\\right)", { x: 0 }, true],
    ["\\operatorname{order}+1", { order: 2 }, 3],
  ])("%s evaluates", (latex, scope, expected) => {
    expect(parser.parse(latex).evaluate(new Map(Object.entries(scope)))).toBe(
      expected,
    );
  });
});

describe("cases", () => {
  const SEC_CSC = String.raw`\begin{cases}\sqrt{3}\sec x & x<\frac{\pi}{6}\\ \csc x & \text{otherwise}\end{cases}`;
  const ONE_TWO = (env: string, condition: string) =>
    String.raw`\begin{${env}}1 & ${condition}\\ 2 & \text{otherwise}\end{${env}}`;
  const evaluate = (latex: string, scope: Record<string, unknown> = {}) =>
    parser.parse(latex).evaluate(new Map(Object.entries(scope)));

  test.each([
    [SEC_CSC, { x: 0 }, Math.sqrt(3)],
    [SEC_CSC, { x: 1 }, 1 / Math.sin(1)],
    [
      String.raw`\begin{cases}1 & x<0\\ 2 & x=0\\ 3 & \text{else}\end{cases}`,
      { x: 0 },
      2,
    ],
    [
      String.raw`\begin{cases}1 & x<0\\ 2 & x==0\\ 3 & \text{else}\end{cases}`,
      { x: 0 },
      2,
    ],
    [String.raw`\begin{cases}1 & x<=0\\ 2 & x!=0\end{cases}`, { x: 0 }, 1],
    [
      String.raw`\begin{cases}1 & x<0\\ 2 & \text{else}\end{cases}`,
      { x: 1 },
      2,
    ],
    [String.raw`\begin{cases}1 & x<0\end{cases}`, { x: 1 }, NaN],
    [String.raw`\begin{cases}1 & x<0\\ 2 & \end{cases}`, { x: 1 }, 2],
    [ONE_TWO("dcases", String.raw`\text{if }x<0`), { x: -1 }, 1],
    [ONE_TWO("rcases", String.raw`\text{for }x<0`), { x: 1 }, 2],
    [
      String.raw`\begin{cases}1 & x<0\\ 2 & \text{Otherwise}\end{cases}`,
      { x: 1 },
      2,
    ],
    // Only the chosen piece runs: the other's y is undefined.
    [
      String.raw`\begin{cases}0 & x<0\\ y & \text{otherwise}\end{cases}`,
      { x: -1 },
      0,
    ],
    [
      ONE_TWO("cases", String.raw`x>0\operatorname{\mathrm{and}}y>0`),
      { x: 1, y: 1 },
      1,
    ],
    [
      String.raw`\begin{cases}\begin{cases}1 & y<0\\ 2 & \text{otherwise}\end{cases} & x<0\\ 3 & \text{otherwise}\end{cases}`,
      { x: -1, y: 1 },
      2,
    ],
    [`2${ONE_TWO("cases", "x<0")}+1`, { x: 1 }, 5],
    [`${ONE_TWO("cases", "x<0")}+${ONE_TWO("cases", "x<0")}`, { x: 1 }, 4],
    // A name before the brace multiplies; a function command still applies.
    [`x${ONE_TWO("cases", "x<0")}`, { x: 3 }, 6],
    // Any name does, however it is written.
    [`x2${ONE_TWO("cases", "x<0")}`, { x2: 3, x: 1 }, 6],
    [`\\ell${ONE_TWO("cases", "x<0")}`, { ell: 3, x: 1 }, 6],
    [`\\operatorname{T}${ONE_TWO("cases", "x<0")}`, { T: 3, x: 1 }, 6],
    // As `1/x\sqrt{4}` does: an explicit product would give 1/2.
    [`1/x${ONE_TWO("cases", "x<0")}`, { x: 4 }, 0.125],
    [`\\sin x${ONE_TWO("cases", "x<0")}`, { x: 1 }, 2 * Math.sin(1)],
    [
      String.raw`x\begin{cases}x${ONE_TWO("cases", "x<0")} & x>0\end{cases}`,
      { x: 3 },
      18,
    ],
    [`a_{12}${ONE_TWO("cases", "x<0")}`, { a_12: 3, x: 1 }, 6],
    [`x_{\\hat{e}1}${ONE_TWO("cases", "x<0")}`, { x_e$hat1: 3, x: 1 }, 6],
    [
      String.raw`t_{\operatorname{max}}${ONE_TWO("cases", "x<0")}`,
      { t_max: 3, x: 1 },
      6,
    ],
    [
      `\\operatorname{norm}\\left(\\hat{k}${ONE_TWO("cases", "x<0")}\\right)`,
      { x: 1 },
      2,
    ],
    [`\\pi${ONE_TWO("cases", "x<0")}`, { x: -1 }, Math.PI],
    [`\\varrho${ONE_TWO("cases", "x<0")}`, { varrho: 3, x: 1 }, 6],
    [`\\sin${ONE_TWO("cases", "x<0")}`, { x: 1 }, Math.sin(2)],
    // As `\sin\sqrt{4}^2` does, the sine takes the power too.
    [`\\sin${ONE_TWO("cases", "x<0")}^2`, { x: 1 }, Math.sin(4)],
    [`\\operatorname{abs}${ONE_TWO("cases", "x>0")}`, { x: -1 }, 2],
    [String.raw`\left(${ONE_TWO("cases", "x<0")}\right)^2`, { x: 1 }, 4],
    [String.raw`\frac{${ONE_TWO("cases", "x<0")}}{4}`, { x: 1 }, 0.5],
  ])("%s at %o", (latex, scope, expected) => {
    expect(evaluate(latex, scope)).toBe(expected);
  });

  test.each([
    String.raw`\begin{cases}1, & x<0\\ 2. & \text{otherwise}\end{cases}`,
    String.raw`\begin{cases}1 & x<0;\\ 2 & \text{otherwise}\end{cases}`,
  ])("punctuation after a cell is ignored: %s", (latex) => {
    expect(evaluate(latex, { x: -1 })).toBe(1);
    expect(evaluate(latex, { x: 1 })).toBe(2);
  });

  test.each([
    // The first two as before a `\sqrt{4}`.
    [`\\max${ONE_TWO("cases", "x<0")}`, /^Put the arguments of max in/],
    [`\\sin${ONE_TWO("cases", "x<0")}x`, /^Put the argument of sin in/],
    [`x.${ONE_TWO("cases", "x<0")}`, /^Remove the "\." before/],
  ])("%s is an error", (latex, message) => {
    expect(() => parser.parse(latex)).toThrow(message);
  });

  test("defines a function", () => {
    const f = parser
      .parse(definition(String.raw`f\left(x\right)=${SEC_CSC}`))
      .evaluate(new Map()) as (x: number) => number;
    expect(f(0)).toBe(Math.sqrt(3));
  });

  test("every piece's names are dependencies, NaN's aren't", () => {
    expect(
      parser.parse(String.raw`\begin{cases}a & x<0\end{cases}`).dependencies,
    ).toEqual(new Set(["a", "x"]));
  });

  test.each([
    [
      String.raw`\begin{cases}1 & \text{otherwise}\\ 2 & x<0\end{cases}`,
      /^Piece 1, condition: Only the last piece can be "otherwise"\.$/,
    ],
    [
      String.raw`\begin{cases}1 & \\ 2 & \text{otherwise}\end{cases}`,
      /^Piece 1, condition: Add a condition; only the last piece can leave it empty\.$/,
    ],
    [
      String.raw`\begin{cases}1 & x<0\\ 2 & \placeholder{}\end{cases}`,
      /^Piece 2, condition: Fill this in\.$/,
    ],
    [
      String.raw`\begin{cases} & x<0\\ 2 & \text{otherwise}\end{cases}`,
      /^Piece 1, value: Add a value\.$/,
    ],
    [
      String.raw`\begin{cases}1 & \text{if} & x<0\\ 2 & \text{otherwise}\end{cases}`,
      /^Piece 1, condition: A piece has a value and a condition; remove the extra &\.$/,
    ],
    // A piece inside a piece is named by both.
    [
      String.raw`\begin{cases}1 & x<0\\ \begin{cases}\placeholder{} & y<0\\ 2 & \text{otherwise}\end{cases} & \text{otherwise}\end{cases}`,
      /^Piece 2, value: piece 1, value: Fill this in\.$/,
    ],
    // The first incomplete piece is named, not the last.
    [
      String.raw`\begin{cases}\placeholder{} & \placeholder{}\\ \placeholder{} & \text{otherwise}\end{cases}`,
      /^Piece 1, value: /,
    ],
  ])("%s is an error", (latex, message) => {
    expect(() => parser.parse(latex)).toThrow(message);
  });

  test.each([
    [
      String.raw`\begin{cases}1+ & x<0\\ 2 & \text{otherwise}\end{cases}`,
      /^Piece 1, value: Unexpected end of expression/,
    ],
    [
      String.raw`\begin{cases}1 & x<0\\ 2 & x<\end{cases}`,
      /^Piece 2, condition: /,
    ],
    [
      String.raw`\begin{cases}1 & x<0\\ \begin{cases}1 & y<\\ 2 & \text{otherwise}\end{cases} & \text{otherwise}\end{cases}`,
      /^Piece 2, value: piece 1, condition: /,
    ],
    // Parses alone, as two statements, but not inside the conditional.
    [
      String.raw`\begin{cases}1 & x<0;y<1\\ 2 & \text{otherwise}\end{cases}`,
      /^Piece 1, condition: /,
    ],
  ])("a syntax error in %s names its piece", (latex, message) => {
    expect(() => parser.parse(latex)).toThrow(message);
  });

  test("a vector condition explains itself", () => {
    const message = /condition must be a single number.*norm.*dot/i;
    expect(() => evaluate(String.raw`\left[1,2\right]<3\ ?\ 1:2`)).toThrow(
      message,
    );
    const f = parser
      .parse(
        definition(
          String.raw`f\left(x\right)=\begin{cases}1 & \left[x,1\right]<3\\ 2 & \text{otherwise}\end{cases}`,
        ),
      )
      .evaluate(new Map()) as (x: number) => number;
    expect(() => f(0)).toThrow(message);
    expect(() => f(0)).not.toThrow(/\.\.$/);
  });

  test("a non-vector condition mathjs can't test keeps mathjs's message", () => {
    const g = (y: number) => y;
    expect(() => evaluate(String.raw`g\ ?\ 1:2`, { g })).toThrow(
      /^Unsupported type of condition/,
    );
  });

  test("a definition's piece error is on its right side", () => {
    let error: unknown;
    try {
      parser.parse(
        definition(
          String.raw`f\left(x\right)=\begin{cases}1+ & x<0\\ 2 & \text{otherwise}\end{cases}`,
        ),
      );
    } catch (err) {
      error = err;
    }
    invariant(error instanceof DetailedAssignmentError);
    expect(error.lhs).toBeUndefined();
    expect(error.rhs?.message).toMatch(/^Piece 1, value: /);
  });
});

describe("names in messages", () => {
  const { parse } = parser;
  it("a definition in a value writes its target with names as labels", () => {
    const value = String.raw`v_{\theta}\left[\hat{e}\right]=5`;
    expect(getError(() => parse(value)).message).toBe(
      'Remove "\\(v_{\\theta}[\\hat{e}]\\) =": this field can\'t define a name.',
    );
  });

  it("a definition in an array writes its left side as it is stored", () => {
    const err = getError(() =>
      parse({ type: "array", items: [definition("v_{\\theta}=1")] }),
    );
    invariant(err instanceof AggregateError);
    expect(err.errors[0].message).toBe(
      'Remove "\\(v_{\\theta}\\) =": this field can\'t define a name.',
    );
  });

  it("a power of a function", () => {
    expect(getError(() => parse("\\sin^{v_{\\theta}}x")).message).toBe(
      "Write sin^\\(v_{\\theta}\\) … as sin(…)^\\(v_{\\theta}\\).",
    );
  });

  it("a call to a name that isn't a function", () => {
    const scope = new Map([["v_theta", 1]]);
    const call = String.raw`v_{\theta}\left(2\right)`;
    const err = getError(() => parse(call).evaluate(scope));
    expect(err.message).toBe(
      "'\\(v_{\\theta}\\)' is not a function; its value is:\n  1",
    );
  });

  it("a call to a name that isn't a function, inside a function", () => {
    const f = parse(
      definition(String.raw`f_{1}\left(x\right)=v_{\theta}\left(x\right)`),
    ).evaluate(new Map([["v_theta", 1]]));
    invariant(typeof f === "function");
    expect(getError(() => f(2)).message).toBe(
      "Error evaluating \\(f_{1}\\): '\\(v_{\\theta}\\)' is not a function; its value is:\n  1.",
    );
  });

  it("a call to a parameter that isn't a function", () => {
    const f = parse(
      definition(String.raw`f\left(v_{\theta}\right)=v_{\theta}\left(2\right)`),
    ).evaluate();
    invariant(typeof f === "function");
    expect(getError(() => f(1)).message).toBe(
      "Error evaluating \\(f\\): Argument '\\(v_{\\theta}\\)' was not a function; received: 1.",
    );
  });
});
