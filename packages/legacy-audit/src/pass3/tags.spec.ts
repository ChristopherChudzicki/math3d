import { describe, expect, it } from "vitest";
import { appliesTo, literal, tagsFor, type Item } from "./tags.ts";

const item = (type: string, properties: Item["properties"] = {}): Item => ({
  id: "1",
  type,
  properties: {
    visible: true,
    opacity: "1",
    zBias: "0",
    zIndex: "0",
    labelVisible: "true",
    shaded: "false",
    gridOpacity: "0",
    ...properties,
  },
});

describe("literal", () => {
  it.each([
    ["0.5", 0.5],
    ["+1.5", 1.5],
    ["-2", -2],
    ["\\ 3\\ ", 3],
  ])("reads %s", (text, value) => {
    expect(literal(text)).toBe(value);
  });

  it.each(["a", "\\frac{1}{2}", "", "1+1"])("rejects %s", (text) => {
    expect(literal(text)).toBeNull();
  });
});

describe("tagsFor", () => {
  it("tags nothing for default items and a perspective camera", () => {
    expect(
      tagsFor([
        item("CAMERA", { isOrthographic: "false" }),
        item("AXIS"),
        item("EXPLICIT_SURFACE"),
      ]),
    ).toEqual([]);
  });

  it("tags real roots only when told, since items can't show them", () => {
    expect(tagsFor([item("EXPLICIT_SURFACE")], { realRoot: true })).toEqual([
      "real_root",
    ]);
  });

  it("tags a computed camera over axes other than [-5, 5]", () => {
    const camera = item("CAMERA", {
      isOrthographic: "false",
      useRelative: "false",
    });
    const axes = (zMax: string) =>
      ["x", "y", "z"].map((axis) =>
        item("AXIS", { axis, min: "-5", max: axis === "z" ? zMax : "5" }),
      );
    expect(tagsFor([camera, ...axes("15")])).toContain("react_computed_camera");
    expect(tagsFor([camera, ...axes("5")])).not.toContain(
      "react_computed_camera",
    );
  });

  it("tags an orthographic camera", () => {
    expect(tagsFor([item("CAMERA", { isOrthographic: "true" })])).toEqual([
      "orthographic_camera",
    ]);
  });

  it("tags implicit surfaces, and translucent ones separately", () => {
    expect(tagsFor([item("IMPLICIT_SURFACE")])).toEqual(["implicit_surface"]);
    expect(tagsFor([item("IMPLICIT_SURFACE", { opacity: "0.5" })])).toEqual([
      "implicit_surface",
      "order_independent_transparency",
      "translucent_implicit_surface",
    ]);
  });

  it("tags translucent graphics and shaded surfaces", () => {
    expect(tagsFor([item("POINT", { opacity: "0.5" })])).toEqual([
      "order_independent_transparency",
    ]);
    expect(tagsFor([item("EXPLICIT_SURFACE", { shaded: "true" })])).toEqual([
      "glossy_shading",
    ]);
  });

  it.each([{ opacity: "0.5" }, { zBias: "1" }, { zIndex: "2" }])(
    "tags an axis styled with %o",
    (style) => {
      expect(tagsFor([item("AXIS", style)])).toContain("axis_style");
    },
  );

  it("tags a surface whose gridlines may be visible", () => {
    expect(
      tagsFor([item("PARAMETRIC_SURFACE", { gridOpacity: "0.5" })]),
    ).toEqual(["surface_gridlines"]);
    expect(
      tagsFor([
        item("PARAMETRIC_SURFACE", {
          gridOpacity: "0.5",
          grid1: "0",
          grid2: "0",
        }),
      ]),
    ).toEqual([]);
  });

  it("tags a property that isn't a plain number, since it may apply", () => {
    expect(tagsFor([item("AXIS", { zBias: "b" })])).toEqual(["axis_style"]);
  });

  it("skips items hidden without calculated visibility", () => {
    expect(tagsFor([item("IMPLICIT_SURFACE", { visible: false })])).toEqual([]);
    expect(
      tagsFor([
        item("IMPLICIT_SURFACE", {
          visible: false,
          useCalculatedVisibility: true,
        }),
      ]),
    ).toEqual(["implicit_surface"]);
  });

  it("tags an axis whose label is hidden", () => {
    expect(tagsFor([item("AXIS", { labelVisible: "false" })])).toEqual([
      "react_axis_label",
    ]);
  });

  describe("react_color_range", () => {
    const surface = (rhs: string) =>
      item("PARAMETRIC_SURFACE", {
        color: "rainbow",
        colorExpr: { rhs },
      });
    const zAxis = (min: string, max: string) =>
      item("AXIS", { axis: "z", min, max });
    const z = String.raw`mod\left(\operatorname{rescale}_z\left(z\right),1\right)`;

    it("tags a gradient over an axis whose range isn't [-5, 5]", () => {
      expect(tagsFor([surface(z), zAxis("-5", "+20")])).toContain(
        "react_color_range",
      );
    });

    it("skips [-5, 5], other axes and solid colours", () => {
      expect(tagsFor([surface(z), zAxis("-5", "+5")])).not.toContain(
        "react_color_range",
      );
      expect(tagsFor([surface("u"), zAxis("-5", "+20")])).not.toContain(
        "react_color_range",
      );
      expect(
        tagsFor([
          item("PARAMETRIC_SURFACE", {
            color: "#3090ff",
            colorExpr: { rhs: z },
          }),
          zAxis("-5", "+20"),
        ]),
      ).toEqual([]);
    });
  });
});

describe("color maps", () => {
  const surface = (color: string, rhs: string) =>
    item("EXPLICIT_SURFACE", { color, colorExpr: { rhs } });

  it("tags every gradient as looked up per pixel, and no solid colour", () => {
    expect(tagsFor([surface("rainbow", "Z")])).toEqual(["color_map_per_pixel"]);
    expect(tagsFor([surface("#3090ff", "Z")])).toEqual([]);
  });

  it("tags a Temperature or Blue to Red value that may leave [0, 1]", () => {
    expect(tagsFor([surface("temperature", "2Z")])).toContain("gradient_clamp");
    expect(
      tagsFor([surface("bluered", "\\operatorname{mod}\\left(Z,\\ 1\\right)")]),
    ).not.toContain("gradient_clamp");
    expect(
      tagsFor([
        surface("bluered", String.raw`mod\left(Z,1\right)+mod\left(Y,1\right)`),
      ]),
    ).toContain("gradient_clamp");
  });
});

describe("sample_cap", () => {
  it("tags a count at its kind's cap, which a higher legacy count becomes", () => {
    expect(tagsFor([item("VECTOR_FIELD", { samples3: "128" })])).toEqual([
      "sample_cap",
    ]);
    expect(tagsFor([item("VECTOR_FIELD", { samples3: "127" })])).toEqual([]);
    expect(tagsFor([item("POINT", { samples1: "999999" })])).toEqual([]);
  });
});

describe("react_unparenthesized_call", () => {
  it.each(["\\sin x", "2\\cos\\ \\theta", "\\operatorname{abs}y"])(
    "tags %s",
    (expr) => {
      expect(
        tagsFor([item("EXPLICIT_SURFACE", { expr: { rhs: expr } })]),
      ).toEqual(["react_unparenthesized_call"]);
    },
  );

  it.each([
    "\\sin\\left(x\\right)",
    "\\sin^2\\left(x\\right)",
    String.raw`\sinh\left(x\right)`,
  ])("skips %s", (expr) => {
    expect(
      tagsFor([item("EXPLICIT_SURFACE", { expr: { rhs: expr } })]),
    ).toEqual([]);
  });
});

describe("translucent_tie_order", () => {
  const surface = (id: string, opacity: string) => ({
    ...item("PARAMETRIC_SURFACE", { opacity, zOrder: "" }),
    id,
  });

  it("tags equal-opacity surfaces the two apps order differently", () => {
    const items = [surface("1", "0.5"), surface("2", "0.5")];
    expect(tagsFor(items, { order: { main: ["f"], f: ["1", "2"] } })).toContain(
      "translucent_tie_order",
    );
  });

  it("skips ties both apps order alike, and unequal or opaque surfaces", () => {
    const tree = { main: ["f"], f: ["2", "1"] };
    expect(
      tagsFor([surface("1", "0.5"), surface("2", "0.5")], { order: tree }),
    ).not.toContain("translucent_tie_order");
    const reversed = { main: ["f"], f: ["1", "2"] };
    expect(
      tagsFor([surface("1", "0.5"), surface("2", "0.6")], { order: reversed }),
    ).not.toContain("translucent_tie_order");
    expect(
      tagsFor([surface("1", "1"), surface("2", "1")], { order: reversed }),
    ).toEqual([]);
  });
});

describe("appliesTo", () => {
  it("applies renderer tags to three.js only, math3d-react's to every target", () => {
    expect(appliesTo("implicit_surface", "next:threejs")).toBe(true);
    expect(appliesTo("implicit_surface", "next:mathbox")).toBe(false);
    expect(appliesTo("react_axis_label", "next:mathbox")).toBe(true);
  });
});
