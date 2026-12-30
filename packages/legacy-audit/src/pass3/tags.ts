/**
 * Intended-difference tags, read from a scene's migrated items: which of the
 * three.js renderer's deliberate differences from MathBox (the `approximate`
 * rows of packages/app/src/features/viewport/three/coverage.ts, plus
 * order-independent transparency and glossy shading), and which
 * math3d-react bugs math3d-next doesn't copy, could apply to it. Both lists
 * live on the pass-3 witan task.
 *
 * Properties are LaTeX strings, so a value that isn't a plain number (a
 * variable, an expression) is treated as possibly applying: a wrong tag only
 * costs a review.
 */

export type Item = {
  id: string;
  type: string;
  properties: Record<string, unknown>;
};

/** Apply to the three.js target only. */
const RENDERER_TAGS = {
  implicit_surface:
    "Implicit surfaces have smooth normals (MathBox lights each triangle flat) and draw at any sample count up to the cap (MathBox draws nothing above 5400 triangles). MathBox can march one cell past the domain's max on each axis, so where the domain clips the surface it reaches up to 1/samples of the range further in +x, +y and +z; three.js stops at the domain.",
  translucent_implicit_surface:
    "A translucent closed implicit surface shows its far side through its near side; MathBox does only when lhs − rhs is negative outside the surface.",
  orthographic_camera:
    "Orthographic is a true orthographic camera; MathBox's is a dolly, and there any zBias wins outright.",
  axis_style:
    "Axis ticks take the axis's opacity, zBias and zIndex; MathBox draws them opaque at zBias and zIndex 0.",
  order_independent_transparency:
    "Translucent graphics blend order-independently; MathBox blends them in draw order, so where they overlap (themselves or each other) the colours differ. MathBox's depth writes can also hide a farther translucent surface behind a nearer one, so what lies behind both shows through only the nearer one; order-independently it shows through both, more faintly.",
  glossy_shading:
    "Shaded surfaces have a specular highlight; MathBox lights them matte.",
  surface_gridlines:
    "Surface gridlines are drawn by the surface's own shader: a line is the lit surface color, darkened on a light-colored surface and lightened on a dark-colored one, so it stays visible however the surface is shaded. MathBox draws them in one flat color (a darker tint of the surface, grey on a color map) that can vanish into the shading, at zBias 5 and zIndex 0 whatever the surface's.",
  color_map_per_pixel:
    "A gradient color map is looked up per pixel, so between samples a surface shows the map's own colors (a Rainbow ramp reaches pure green) and a mod(…, 1) wrap stays sharp. MathBox blends the samples' RGB colors, which cuts across the map: duller, muddier colors on a coarse grid. Where a value without an outer mod jumps between neighbouring samples, three.js blends as MathBox does.",
} as const;

/**
 * math3d-react bugs math3d-next doesn't copy, and math3d-next's own choices
 * (owner decisions, 2026-11-12); apply to every target.
 */
const EVERY_TARGET_TAGS = {
  react_color_range:
    "math3d-react normalises a gradient's X, Y, Z over [-5, 5]: it reads the axis range when the surface mounts, before the axes apply theirs. math3d-next uses the axis range.",
  react_computed_camera:
    "math3d-react aims a computed camera (its target is an expression) through the axis range when the camera mounts, before the axes apply theirs, so with axes other than [-5, 5] it looks at the wrong point (MathBoxComponents.js toRelativeCoords). math3d-next uses the axis range, framing the scene as its author set it up.",
  react_axis_label:
    "math3d-react always draws axis labels: its `labelVisible` handler selects `label.label`, a class the axis label lacks. math3d-next hides them.",
  translucent_tie_order:
    "Translucent graphics of equal opacity: math3d-react draws them in id order, math3d-next in reverse tree order (store/scene/state/selectors.ts). With order-independent transparency on, the order doesn't matter.",
  real_root:
    "A negative base to a power within rounding of p/q, q odd and below 100, takes its real root in math3d-next ((-8)^(1/3) = -2). math3d-react gets a complex value it doesn't draw, so there a graph stops where the base turns negative.",
  sample_cap:
    "A literal sample count above math3d-next's cap for its kind (curves 16,384; surfaces 1024 per side; implicit surfaces 192 and vector fields 128 per axis) is translated to the cap, so the item draws more coarsely than math3d-react drew it, or draws where MathBox drew nothing.",
  gradient_clamp:
    "A Temperature or Blue to Red color value outside [0, 1] takes the gradient's end color in math3d-next. math3d-react wraps Temperature's hue (setHSL(0.666(1 − t)), so it cycles every 1.5) and passes Blue to Red's channels through unclamped, which MathBox draws pink above 1. Legacy Rainbow is wrapped in mod(…, 1) by the translator and matches.",
  react_unparenthesized_call:
    "A function applied without parentheses (\\sin x) is an error in math3d-react, which then draws the item with that property's default (an explicit surface draws x^2 − y^2). math3d-next reads \\sin x as sin(x); \\sin 2x is an error in both.",
} as const;

export const TAGS = { ...RENDERER_TAGS, ...EVERY_TARGET_TAGS };

export type Tag = keyof typeof TAGS;

/** Whether a tag applies to a math3d-next target. */
export const appliesTo = (tag: Tag, target: string) =>
  target === "next:threejs" || tag in EVERY_TARGET_TAGS;

const GRIDDED_SURFACES = new Set([
  "EXPLICIT_SURFACE",
  "EXPLICIT_SURFACE_POLAR",
  "PARAMETRIC_SURFACE",
]);

const SHADED_SURFACES = new Set([...GRIDDED_SURFACES, "IMPLICIT_SURFACE"]);

/** The number a property's LaTeX spells, or null if it isn't a plain number. */
export const literal = (value: unknown): number | null => {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return null;
  const text = value.replace(/\\[ ,!;]/g, "").trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  return Number(text);
};

/** Whether a property could hold a value other than `expected`. */
const mayDiffer = (value: unknown, expected: number) =>
  literal(value) !== expected;

const mayBeVisible = (item: Item) =>
  item.properties.visible !== false ||
  item.properties.useCalculatedVisibility === true;

/** math3d-next's largest sample count per item kind (mathitem-configs `MAX_SAMPLES`). */
const SAMPLE_CAPS: Record<string, number> = {
  PARAMETRIC_CURVE: 16384,
  EXPLICIT_SURFACE: 1024,
  EXPLICIT_SURFACE_POLAR: 1024,
  PARAMETRIC_SURFACE: 1024,
  IMPLICIT_SURFACE: 192,
  VECTOR_FIELD: 128,
};

const GRADIENTS = new Set(["rainbow", "bluered", "temperature"]);

/** The axes (x, y, z) a translated colorExpr rescales. */
const rescaledAxes = (colorExpr: unknown) => {
  const rhs = (colorExpr as { rhs?: unknown } | undefined)?.rhs;
  if (typeof rhs !== "string") return [];
  return [...rhs.matchAll(/\\operatorname\{rescale\}_([xyz])/g)].map(
    (m) => m[1],
  );
};

/** Whether a color expression's body is wholly one `mod(g, 1)` call. */
const wrapsAtOne = (colorExpr: unknown) => {
  const rhs = (colorExpr as { rhs?: unknown } | undefined)?.rhs;
  if (typeof rhs !== "string") return false;
  const text = rhs.replace(/\\left|\\right|\\ |\s/g, "");
  const open = /^(\\operatorname\{mod\}|mod)\(/.exec(text)?.[0].length;
  if (!open) return false;
  let depth = 1;
  let lastComma = -1;
  for (let i = open; i < text.length; i += 1) {
    if ("([{".includes(text[i])) depth += 1;
    if (")]}".includes(text[i])) depth -= 1;
    if (depth === 1 && text[i] === ",") lastComma = i;
    if (depth === 0) {
      return i === text.length - 1 && text.slice(lastComma + 1, i) === "1";
    }
  }
  return false;
};

/** A one-argument function command followed by a factor, not a parenthesis. */
const NAME =
  "(?:(?:arc)?(?:sin|cos|tan|sec|csc|cot)h?|ln|log|exp|abs|norm|sign|floor|ceil)";
const UNPARENTHESIZED_CALL = new RegExp(
  String.raw`\\(?:operatorname\{${NAME}\}|${NAME}(?![A-Za-z]))(?:\s|\\ )*(?:[A-Za-z0-9.]|\\(?!left|right|cdot|times|\s))`,
);

const strings = (value: unknown): string[] => {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(strings);
  }
  return [];
};

/**
 * Whether two or more translucent surfaces tie on opacity and math3d-react (by
 * numeric id) and math3d-next (by reverse tree order) draw them in different
 * orders.
 */
const tiesReorder = (items: Item[], order: Record<string, string[]>) => {
  const tree = [...(order.main ?? []), ...(order.setup ?? [])].flatMap(
    (folder) => order[folder] ?? [],
  );
  const ties = new Map<string, string[]>();
  for (const item of items) {
    const p = item.properties;
    if (!GRIDDED_SURFACES.has(item.type) || !mayBeVisible(item)) continue;
    const opacity = literal(p.opacity);
    if (opacity !== null && opacity >= 1) continue;
    const key =
      opacity === null
        ? `?${String(p.opacity)}`
        : String(Math.round((1 - opacity) * 100));
    ties.set(key, [...(ties.get(key) ?? []), item.id]);
  }
  return [...ties.values()].some((ids) => {
    if (ids.length < 2) return false;
    const react = [...ids].sort((a, b) => Number(a) - Number(b));
    const next = [...ids].sort((a, b) => tree.indexOf(b) - tree.indexOf(a));
    return react.some((id, i) => id !== next[i]);
  });
};

/**
 * `order` is the migrated scene's `item_order`. `realRoot` says whether pass
 * 2's replay found a value that real roots change; items alone can't say.
 */
export const tagsFor = (
  items: Item[],
  {
    order = {},
    realRoot = false,
  }: {
    order?: Record<string, string[]>;
    realRoot?: boolean;
  } = {},
): Tag[] => {
  const tags = new Set<Tag>();
  if (realRoot) tags.add("real_root");
  if (tiesReorder(items, order)) tags.add("translucent_tie_order");
  const axes = new Map(
    items
      .filter((item) => item.type === "AXIS")
      .map((item) => [String(item.properties.axis), item.properties]),
  );
  for (const item of items) {
    const p = item.properties;
    if (item.type === "CAMERA") {
      if (p.isOrthographic !== "false") tags.add("orthographic_camera");
      const nonDefaultAxes = ["x", "y", "z"].some((axis) => {
        const range = axes.get(axis);
        return !range || mayDiffer(range.min, -5) || mayDiffer(range.max, 5);
      });
      if (p.useRelative === "false" && nonDefaultAxes) {
        tags.add("react_computed_camera");
      }
      continue;
    }
    if (!mayBeVisible(item)) continue;
    if (p.opacity !== undefined && mayDiffer(p.opacity, 1)) {
      tags.add("order_independent_transparency");
    }
    if (SHADED_SURFACES.has(item.type) && p.shaded !== "false") {
      tags.add("glossy_shading");
    }
    if (item.type === "IMPLICIT_SURFACE") {
      tags.add("implicit_surface");
      if (mayDiffer(p.opacity, 1)) tags.add("translucent_implicit_surface");
    }
    if (
      item.type === "AXIS" &&
      (mayDiffer(p.opacity, 1) ||
        mayDiffer(p.zBias, 0) ||
        mayDiffer(p.zIndex, 0))
    ) {
      tags.add("axis_style");
    }
    if (item.type === "AXIS" && p.labelVisible !== "true") {
      tags.add("react_axis_label");
    }
    if (
      GRIDDED_SURFACES.has(item.type) &&
      mayDiffer(p.gridOpacity, 0) &&
      mayDiffer(p.gridWidth, 0) &&
      (mayDiffer(p.grid1, 0) || mayDiffer(p.grid2, 0))
    ) {
      tags.add("surface_gridlines");
    }
    if (
      GRIDDED_SURFACES.has(item.type) &&
      GRADIENTS.has(String(p.color)) &&
      rescaledAxes(p.colorExpr).some((axis) => {
        const range = axes.get(axis);
        return !range || mayDiffer(range.min, -5) || mayDiffer(range.max, 5);
      })
    ) {
      tags.add("react_color_range");
    }
    if (GRIDDED_SURFACES.has(item.type) && GRADIENTS.has(String(p.color))) {
      tags.add("color_map_per_pixel");
      if (p.color !== "rainbow" && !wrapsAtOne(p.colorExpr)) {
        tags.add("gradient_clamp");
      }
    }
    // The translator lowers a count above the cap to the cap.
    if (
      ["samples", "samples1", "samples2", "samples3"].some(
        (f) => (literal(p[f]) ?? 0) >= SAMPLE_CAPS[item.type],
      )
    ) {
      tags.add("sample_cap");
    }
    if (strings(p).some((s) => UNPARENTHESIZED_CALL.test(s))) {
      tags.add("react_unparenthesized_call");
    }
  }
  return [...tags].sort();
};
