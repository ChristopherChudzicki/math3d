import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  MathItemType,
  mathItemConfigs,
  type MathItemPatch,
} from "@math3d/mathitem-configs";
import samplePoints from "../sample_points.json";
import { evaluateScene } from "./evaluateNext";

const make = <T extends MathItemType>(
  type: T,
  id: string,
  properties: Record<string, unknown> = {},
) => {
  const item = mathItemConfigs[type].make(id);
  return {
    ...item,
    properties: { ...item.properties, ...properties },
  } as MathItemPatch;
};

describe("evaluateScene", () => {
  beforeAll(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterAll(() => {
    vi.restoreAllMocks();
  });

  const result = () =>
    evaluateScene({
      items: [
        make(MathItemType.Variable, "a", {
          value: { type: "assignment", lhs: "a", rhs: "1" },
        }),
        make(MathItemType.Variable, "f", {
          value: { type: "assignment", lhs: "f\\left(x\\right)", rhs: "x^2+" },
        }),
        make(MathItemType.Variable, "h", {
          value: { type: "assignment", lhs: "h\\left(x\\right)", rhs: "x^2" },
        }),
        make(MathItemType.Variable, "y", {
          value: { type: "assignment", lhs: "y", rhs: "f\\left(2\\right)" },
        }),
        make(MathItemType.Point, "p", {
          coords: "\\left[a,qq,0\\right]",
        }),
        make(MathItemType.ParametricCurve, "c", {
          expr: {
            type: "function",
            params: ["t"],
            rhs: "\\left[t,\\operatorname{diff}\\left(h\\right)\\left(t\\right),0\\right]",
          },
        }),
        make(MathItemType.VariableSlider, "s", {
          range: { type: "array", items: ["-5", "qq"] },
        }),
        make(MathItemType.VariableSlider, "t", {
          range: { type: "array", items: ["-5", "\\left[1"] },
        }),
        make(MathItemType.Point, "q", { coords: "\\left[1,2" }),
        make(MathItemType.ExplicitSurface, "e"),
        make(MathItemType.ExplicitSurface, "big", { samples1: "2000" }),
        make(MathItemType.ExplicitSurface, "neg", { samples1: "-3" }),
      ],
    });

  it("tags each field with its stage", () => {
    const r = result();
    expect(r.a.value).toMatchObject({ status: "ok", value: 1 });
    expect(r.p.coords).toMatchObject({ status: "eval", deps: ["a-value"] });
    expect(r.q.coords.status).toBe("parse");
    // A limit, not a goal: math3d-react reports an error for a function that
    // throws wherever it is sampled (here diff(h)·t, a function times a
    // number). Validation doesn't call a function, so this one has a value.
    const points = (r.c.expr as { value: { at: unknown[] } }).value.at;
    expect(r.c.expr.status).toBe("ok");
    expect(points).toEqual(
      points.map(() => Array(3).fill({ nonfinite: "NaN" })),
    );
    expect(r.neg.samples1.status).toBe("validate");
  });

  it("reports a count over its cap as the cap, which the app draws", () => {
    expect(result().big.samples1).toMatchObject({ status: "ok", value: 1024 });
  });

  it("keeps deps on an assignment whose right-hand side fails to parse", () => {
    const r = result();
    expect(r.f.value.status).toBe("parse");
    expect(r.y.value).toMatchObject({ status: "eval", deps: ["f-value"] });
  });

  it("reports array elements separately", () => {
    const r = result();
    expect(r.s.range.elements).toEqual([
      { status: "ok" },
      { status: "eval", message: expect.stringContaining("qq") },
    ]);
    expect(r.t.range.elements).toMatchObject([
      { status: "ok" },
      { status: "parse" },
    ]);
  });

  it("writes a name in a message as the parser spells it", () => {
    const r = evaluateScene({
      items: [
        make(MathItemType.VariableSlider, "s", {
          range: { type: "array", items: ["-5", "v_{\\theta}"] },
        }),
      ],
    });
    expect(r.s.range.elements).toEqual([
      { status: "ok" },
      { status: "eval", message: "Undefined symbol v_theta" },
    ]);
  });

  it("reports a surface domain's functions without their order", () => {
    const { domain } = result().e;
    expect(domain.status).toBe("ok");
    expect(domain.value).toEqual([
      { fn: 1, at: expect.any(Array) },
      { fn: 1, at: expect.any(Array) },
    ]);
  });
});

describe("evaluateScene's surface colors", () => {
  beforeAll(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterAll(() => {
    vi.restoreAllMocks();
  });

  const bounds = { x: ["-2", "6"], y: ["1", "3"], z: ["-8", "0"] };
  const axis = (name: string, [min, max]: string[]) =>
    make(MathItemType.Axis, `axis-${name}`, { axis: name, min, max });
  const color = (
    type: MathItemType,
    params: string[],
    rhs: string,
    overrides: Partial<typeof bounds> = {},
  ) =>
    evaluateScene({
      items: [
        ...Object.entries({ ...bounds, ...overrides }).map(([n, b]) =>
          axis(n, b),
        ),
        make(type, "s", {
          colorExpr: { type: "function", params, rhs },
        }),
      ],
    }).s.colorExpr;
  const parametric = (rhs: string, overrides?: Partial<typeof bounds>) =>
    color(
      MathItemType.ParametricSurface,
      ["x", "y", "z", "u", "v"],
      rhs,
      overrides,
    );
  const points = (samplePoints as Record<string, number[][]>)["5"];
  const at = (i: number) => points.map((p) => expect.closeTo(p[i], 9));
  const rescaleZ = "\\operatorname{rescale}_z\\left(z\\right)";

  it("calls a parametric surface's color in math3d-react's X, Y, Z, u, v", () => {
    expect(parametric(rescaleZ).value).toEqual({ fn: 5, at: at(2) });
  });

  it.each([
    { rhs: "\\operatorname{rescale}_x\\left(x\\right)", arg: 0 },
    { rhs: "x", arg: 3 },
  ])(
    "takes an explicit surface's x from X only when its body rescales x: $rhs",
    ({ rhs, arg }) => {
      const got = color(MathItemType.ExplicitSurface, ["x", "y", "z"], rhs);
      expect(got.value).toEqual({ fn: 5, at: at(arg) });
    },
  );

  it("doesn't sample a color that rescales a flat axis", () => {
    const got = parametric(rescaleZ, { z: ["0", "0"] });
    expect(got.value).toEqual({ fn: 5, at: null, flat_axis: true });
  });

  it("samples a color whose unused axis has an invalid bound", () => {
    const got = parametric(rescaleZ, { x: ["", "6"] });
    expect(got.value).toEqual({ fn: 5, at: at(2) });
  });

  it("traces a color through rescale to its axis's bounds", () => {
    expect(parametric(rescaleZ).deps).toEqual(["axis-z-min", "axis-z-max"]);
  });

  it("samples a color at every point after one where it throws", () => {
    // The sum throws where u < 0: first at the third point's u = -2.
    const { at: values } = parametric(
      String.raw`u<0?\left[1,2\right]+\left[1,2,3\right]:u`,
    ).value as { at: unknown[] };
    expect(values[2]).toEqual({ nonfinite: "NaN" });
    expect(points[5][3]).toBe(0.5);
    expect(values[5]).toBe(0.5);
  });

  it("samples a Rainbow color's body inside the translator's mod(…, 1)", () => {
    // Complex where u < 0, where mod gives NaN.
    const body = "\\log\\left(u\\right)";
    const rainbow = (rhs: string) =>
      evaluateScene({
        items: [
          make(MathItemType.ParametricSurface, "s", {
            color: "rainbow",
            colorExpr: {
              type: "function",
              params: ["x", "y", "z", "u", "v"],
              rhs,
            },
          }),
        ],
      }).s.colorExpr.value;
    expect(rainbow(`\\operatorname{mod}\\left(${body},1\\right)`)).toEqual(
      rainbow(body),
    );
  });
});
