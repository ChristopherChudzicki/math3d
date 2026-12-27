import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import { decodePng } from "@/utils/decodePng";

type Rgb = [number, number, number];

const RED = "#ff0000";
const BLUE = "#0000ff";
const GREEN = "#00ff00";

const plane = (
  height: number | string,
  color: string,
  opacity: string,
  more: object = {},
) => ({
  expr: {
    type: "function" as const,
    params: ["x", "y"],
    rhs: String(height),
  },
  color,
  opacity,
  shaded: "false",
  gridOpacity: "0",
  ...more,
});

/**
 * An opaque red plane over a translucent blue one. The default camera looks
 * down on them, so the blue one shows only where it sticks out.
 */
export const redOverBlue = (): SceneBuilder => {
  const scene = new SceneBuilder();
  scene
    .folder()
    .explicitSurface(plane(1, RED, "1"))
    .explicitSurface(plane(-1, BLUE, "0.5"));
  return scene;
};

/**
 * A translucent blue plane over an opaque red one, with a `zOrder` that draws
 * the blue one first: in MathBox's order it then hides the red one.
 */
export const blueFirstOverRed = (): SceneBuilder => {
  const scene = new SceneBuilder();
  scene
    .folder()
    .explicitSurface(plane(1, BLUE, "0.5", { zOrder: "-1" }))
    .explicitSurface(plane(-1, RED, "1"));
  return scene;
};

/**
 * A translucent blue plane over a translucent red one, with `zOrder`s that
 * draw `first` first and both after everything else in the scene.
 */
export const translucentPair = (first: "blue" | "red"): SceneBuilder => {
  const [blue, red] = first === "blue" ? ["100", "101"] : ["101", "100"];
  const scene = new SceneBuilder();
  scene
    .folder()
    .explicitSurface(plane(1, BLUE, "0.5", { zOrder: blue }))
    .explicitSurface(plane(-1, RED, "0.5", { zOrder: red }));
  return scene;
};

const square = (half: number) => {
  const side = {
    type: "function" as const,
    rhs: String.raw`\left[-${half},${half}\right]`,
  };
  return {
    type: "array" as const,
    items: [
      { ...side, params: ["y"] },
      { ...side, params: ["x"] },
    ],
  };
};

/**
 * An opaque red plane among the axes and grid, whose lines and labels have
 * antialiased edges, with `more` items, seen from above.
 */
export const opaqueAmongAxes = (...more: ReturnType<typeof plane>[]) => {
  const scene = new SceneBuilder().camera({
    position: String.raw`\left[2,-4,8\right]`,
  });
  const folder = scene
    .folder()
    .explicitSurface(plane(1, RED, "1", { domain: square(3) }));
  more.forEach((p) => folder.explicitSurface(p));
  return scene;
};

/** A small translucent blue plane just under `opaqueAmongAxes`'s, which hides it. */
export const underRed = () => plane(0.9, BLUE, "0.5", { domain: square(1) });

/**
 * Two translucent planes over `opaqueAmongAxes`'s, not shown: blue at 0.5
 * over green at 0.8, the blue one drawn first.
 */
export const hiddenPairOverRed = () =>
  (["blue", "green"] as const).map((name, i) =>
    plane(2 - 0.5 * i, name === "blue" ? BLUE : GREEN, i ? "0.8" : "0.5", {
      domain: square(2),
      description: `${name} plane`,
      visible: false,
      zOrder: String(100 + i),
    }),
  );

/**
 * Just `planes`, without the axes and grid that cross the middle of the
 * viewport, so its color is theirs alone.
 */
const planesOnly = (...planes: ReturnType<typeof plane>[]): SceneBuilder => {
  const scene = new SceneBuilder();
  (["x", "y", "z"] as const).forEach((axis) =>
    scene.axis(axis, { visible: false }),
  );
  scene.grid("xy", { visible: false });
  const folder = scene.folder();
  planes.forEach((p) => folder.explicitSurface(p));
  return scene;
};

/** `top` over `under` at `alpha`, channel by channel, as sRGB values. */
const over = (top: Rgb, alpha: number, under: Rgb): Rgb =>
  top.map((channel, i) => alpha * channel + (1 - alpha) * under[i]) as Rgb;

const WHITE_RGB: Rgb = [255, 255, 255];
const RED_RGB: Rgb = [255, 0, 0];
const BLUE_RGB: Rgb = [0, 0, 255];

/**
 * Where `frontOverBack`'s planes overlap, over the white background. The back
 * plane is the more opaque, so a front layer that takes both planes (a lost
 * depth record or a mirrored read, say) misses this by about 40 levels, and
 * the one-pass blend by about 90.
 */
export const FRONT_OVER_BACK_COLOR = over(
  BLUE_RGB,
  0.5,
  over(RED_RGB, 0.8, WHITE_RGB),
);

/** Where `hiddenPairOverRed`'s planes, shown, overlap the opaque red one. */
export const PAIR_OVER_RED_COLOR = over(
  BLUE_RGB,
  0.5,
  over([0, 255, 0], 0.8, RED_RGB),
);

/** A blue plane at opacity 0.5 over a red one at 0.8, with `back` on the red one. */
export const frontOverBack = (back: object = {}) =>
  planesOnly(plane(1, BLUE, "0.5"), plane(-1, RED, "0.8", back));

/**
 * `frontOverBack`'s planes far outside the axes' box, at z = 200 and 160,
 * seen from far above: they lie tens of the box's sizes from its center.
 */
export const frontOverBackFarAway = () =>
  planesOnly(
    plane(200, BLUE, "0.5", { domain: square(400) }),
    plane(160, RED, "0.8", { domain: square(400) }),
  ).camera({
    position: String.raw`\left[0,-40,600\right]`,
    target: String.raw`\left[0,0,180\right]`,
  });

/**
 * `frontOverBack` seen orthographically from under both planes, looking down
 * and zoomed far in: they lie behind the camera, where an orthographic view
 * still draws, and inside the scene's radius.
 */
export const frontOverBackBehindOrthographic = () =>
  frontOverBack().camera({
    isOrthographic: "true",
    position: String.raw`\left[0,-0.00001,-3\right]`,
    target: String.raw`\left[0,0,-3.001\right]`,
  });

/**
 * Half the gap between the near layers, in z: drawn at half the scale of x
 * and y, they lie 0.0002 scene radii apart, a twentieth of the zone (0.004
 * radii). Two layers that far apart composite exactly behind a front layer
 * at opacity up to about 0.8, as at 0.5 in the cases:
 * `FRONT_SHARPNESS` in `OitFrame`.
 */
const NEAR = 0.0015;

/** Straight above the near layers, so their gap lies along the view axis. */
const aboveNear = {
  position: String.raw`\left[0,-0.01,3\right]`,
  target: String.raw`\left[0,0,0\right]`,
};

/** `frontOverBack`'s planes, `NEAR` above and below z = 0. */
export const frontOverBackNear = () =>
  planesOnly(plane(NEAR, BLUE, "0.5"), plane(-NEAR, RED, "0.8")).camera(
    aboveNear,
  );

/**
 * `frontOverBack`'s planes 10⁻⁶ scene radii apart. The weight barely falls
 * across that gap, so both count fully in the front layer.
 */
export const frontOverBackTouching = () =>
  planesOnly(
    plane(NEAR / 200, BLUE, "0.5"),
    plane(-NEAR / 200, RED, "0.8"),
  ).camera(aboveNear);

/**
 * Where `frontOverBackTouching`'s planes overlap: their colors mixed by alpha,
 * over the white background at their joint coverage.
 */
export const TOUCHING_COLOR = over(
  [(0.8 * 255) / 1.3, 0, (0.5 * 255) / 1.3],
  1 - 0.5 * 0.2,
  WHITE_RGB,
);

/** The slope of `crossing`'s planes in z per unit of y. */
const CROSSING_SLOPE = 0.06;

/**
 * Blue at 0.3 rising with y and red at 0.9 falling, seen from above: they
 * cross along the x axis, a line across the middle of the viewport.
 */
export const crossing = () =>
  planesOnly(
    plane(`${CROSSING_SLOPE}y`, BLUE, "0.3"),
    plane(`-${CROSSING_SLOPE}y`, RED, "0.9"),
  ).camera(aboveNear);

/**
 * `frontOverBack`'s planes, both at z = 0, seen from above, with these
 * `zBias`es. Each unit of bias moves a plane's record a zone toward the
 * viewer, so a plane one unit behind lies wholly in the blend.
 */
export const coincidentPlanes = (zBias: { blue: number; red: number }) =>
  planesOnly(
    plane(0, BLUE, "0.5", { zBias: String(zBias.blue) }),
    plane(0, RED, "0.8", { zBias: String(zBias.red) }),
  ).camera(aboveNear);

/** A green plane at 0.8, 0.02 scene radii below z = 0: well past the zone. */
const greenBelow = () => plane(-0.3, GREEN, "0.8");

/**
 * `coincidentPlanes({ blue: 1, red: 0 })` over `greenBelow`: the red plane
 * lies a zone behind the blue, wholly in the blend with the green one.
 */
export const coincidentPairOverGreen = () =>
  planesOnly(
    plane(0, BLUE, "0.5", { zBias: "1" }),
    plane(0, RED, "0.8"),
    greenBelow(),
  ).camera(aboveNear);

/** `coincidentPairOverGreen` without the blue plane. */
export const redOverGreen = () =>
  planesOnly(plane(0, RED, "0.8"), greenBelow()).camera(aboveNear);

/** `FRONT_OVER_BACK_COLOR`'s blue plane over `under`. */
export const blueOver = (under: Rgb): Rgb => over(BLUE_RGB, 0.5, under);

/** `FRONT_OVER_BACK_COLOR` with the red plane in front. */
export const RED_OVER_BLUE_COLOR = over(
  RED_RGB,
  0.8,
  over(BLUE_RGB, 0.5, WHITE_RGB),
);

/**
 * The gap between neighbouring layers of `threeLayers`, in z: 0.0005 scene
 * radii, an eighth of the zone.
 */
const LAYER_GAP = 5 * NEAR;

/** Three planes at opacity 0.6, `LAYER_GAP` apart: blue over green over red. */
export const threeLayers = () =>
  planesOnly(
    plane(LAYER_GAP, BLUE, "0.6"),
    plane(0, GREEN, "0.6"),
    plane(-LAYER_GAP, RED, "0.6"),
  ).camera(aboveNear);

/** `OitFrame`'s split of `alpha`, `x` zones behind the nearest depth. */
const splitAt = (alpha: number, x: number) => {
  const front = 1 - x * x * (3 - 2 * x);
  return {
    front: 1 - (1 - alpha) ** front,
    blend: 1 - (1 - alpha) ** (1 - front),
  };
};

/** `colors` averaged by `weights`. */
const weighted = (colors: Rgb[], weights: number[]): Rgb => {
  const total = weights.reduce((sum, w) => sum + w, 0);
  return [0, 1, 2].map(
    (i) => colors.reduce((sum, c, k) => sum + c[i] * weights[k], 0) / total,
  ) as Rgb;
};

/** The coverage of layers at `alphas`. */
const covered = (alphas: number[]) =>
  1 - alphas.reduce((rest, alpha) => rest * (1 - alpha), 1);

/**
 * Where `threeLayers`' planes overlap, as `OitFrame` composites them: green
 * and red lie an eighth and a quarter of the zone behind blue, so the split
 * keeps most of each in the front layer, weighed at the floor (1 - 0.6), and
 * blends the rest, weighed by its alpha.
 */
export const THREE_LAYERS_COLOR = (() => {
  const parts = [0, 1 / 8, 1 / 4].map((x) => splitAt(0.6, x));
  const colors = [BLUE_RGB, [0, 255, 0] as Rgb, RED_RGB];
  const fronts = parts.map((part) => part.front);
  const blends = parts.map((part) => part.blend);
  const front = weighted(
    colors,
    fronts.map((alpha, i) => alpha * (i ? 0.4 : 1)),
  );
  const blend = weighted(
    colors,
    blends.map((alpha) => alpha * alpha),
  );
  return over(front, covered(fronts), over(blend, covered(blends), WHITE_RGB));
})();

/**
 * A blue plane over a red one, both at `opacity`. Close together, so the
 * one-pass blend, which weighs them by depth alone, misses opacity 1's color
 * by about 80 levels at 0.99999; still far more than a zone apart.
 */
export const blueOverRedAt = (opacity: string) =>
  planesOnly(plane(0.2, BLUE, opacity), plane(-0.2, RED, opacity));

/** Where `lonePlane` is drawn, over the white background. */
export const LONE_PLANE_COLOR = over(BLUE_RGB, 0.5, WHITE_RGB);

/** One blue plane at opacity 0.5. */
export const lonePlane = () => planesOnly(plane(1, BLUE, "0.5"));

/**
 * `frontOverBack`'s planes, the blue one over y < 0 only, seen from above
 * and a little behind: the blue one covers the lower half of the viewport,
 * its edge just above the middle.
 */
export const frontHalfOverBack = () => {
  const halfDomain = {
    type: "array" as const,
    items: [
      {
        type: "function" as const,
        params: ["y"],
        rhs: String.raw`\left[-5,5\right]`,
      },
      {
        type: "function" as const,
        params: ["x"],
        rhs: String.raw`\left[-5,0\right]`,
      },
    ],
  };
  return planesOnly(
    plane(1, BLUE, "0.5", { domain: halfDomain }),
    plane(-1, RED, "0.8"),
  ).camera({ position: String.raw`\left[0,-2,10\right]` });
};

/**
 * The mean color of a small square in the middle of the viewport, or `below`
 * (a share of its height) under the middle.
 */
const middleColor = async (page: Page, below = 0): Promise<Rgb> => {
  const png = await page.getByTestId("scene").screenshot();
  const { data, width, height } = await decodePng(png);
  const half = 10;
  const sum: Rgb = [0, 0, 0];
  const middle = height * (0.5 + below);
  for (let y = middle - half; y < middle + half; y += 1) {
    for (let x = width / 2 - half; x < width / 2 + half; x += 1) {
      const i = 4 * (Math.floor(y) * width + Math.floor(x));
      sum[0] += data[i];
      sum[1] += data[i + 1];
      sum[2] += data[i + 2];
    }
  }
  const pixels = (2 * half) ** 2;
  return [sum[0] / pixels, sum[1] / pixels, sum[2] / pixels];
};

/**
 * Polls until the middle of the viewport, or `below` it as `middleColor`
 * takes it, is drawn, then returns its color.
 */
export const overlapColor = async (page: Page, below = 0): Promise<Rgb> => {
  await expect
    .poll(async () => Math.min(...(await middleColor(page, below))))
    .toBeLessThan(230);
  return middleColor(page, below);
};

/** Two colors alike to within what dithering and rounding move a channel. */
export const expectSameColor = (actual: Rgb, expected: Rgb) => {
  actual.forEach((channel, i) => {
    expect(Math.abs(channel - expected[i])).toBeLessThan(3);
  });
};

/**
 * How far from the middle `expectExactCrossing` looks, as a share of the
 * viewport's height: 30 pixels in the tests' viewport, so its square spans
 * 20 to 40 pixels from the line, inside the zone (about 190 pixels out),
 * where the weight's floor composites the two layers exactly.
 */
const CROSSING_SIDE = 0.045;

/**
 * For `crossing`: on both sides of the line, where the planes lie within the
 * zone, the nearer one composites over the other exactly.
 */
export const expectExactCrossing = async (page: Page) => {
  expectSameColor(
    await overlapColor(page, -CROSSING_SIDE),
    over(BLUE_RGB, 0.3, over(RED_RGB, 0.9, WHITE_RGB)),
  );
  expectSameColor(
    await overlapColor(page, CROSSING_SIDE),
    over(RED_RGB, 0.9, over(BLUE_RGB, 0.3, WHITE_RGB)),
  );
};

/** Some channel of `actual` is more than 10 levels from `other`'s. */
export const expectDifferentColor = (actual: Rgb, other: Rgb) => {
  const gap = Math.max(
    ...actual.map((channel, i) => Math.abs(channel - other[i])),
  );
  expect(gap).toBeGreaterThan(10);
};

/**
 * The shares of the viewport that are plain red, blue blended over red or
 * white, and red blended into white, as along an antialiased red edge.
 */
export const shares = async (page: Page) => {
  const png = await page.getByTestId("scene").screenshot();
  const { data } = await decodePng(png);
  const half = (value: number) => value > 100 && value < 155;
  let red = 0;
  let blueOverRed = 0;
  let blueOverWhite = 0;
  let redIntoWhite = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    if (r > 230 && g < 25 && b < 25) red += 1;
    if (half(r) && g < 25 && half(b)) blueOverRed += 1;
    if (half(r) && half(g) && b > 230) blueOverWhite += 1;
    if (r > 230 && g > 40 && g < 215 && Math.abs(g - b) < 25) redIntoWhite += 1;
  }
  const pixels = data.length / 4;
  return {
    red: red / pixels,
    blueOverRed: blueOverRed / pixels,
    blueOverWhite: blueOverWhite / pixels,
    redIntoWhite: redIntoWhite / pixels,
  };
};

/** Polls the viewport until `share` of it is drawn, then returns every share. */
export const sharesOnce = async (
  page: Page,
  share: keyof Awaited<ReturnType<typeof shares>>,
) => {
  await expect
    .poll(async () => (await shares(page))[share])
    .toBeGreaterThan(0.01);
  return shares(page);
};

/**
 * For `redOverBlue`: the red plane hides the blue one behind it, which shows
 * where it sticks out, and no frame blends the two.
 */
export const expectRedToHideBlue = async (page: Page) => {
  const { blueOverRed, blueOverWhite } = await sharesOnce(page, "red");
  expect(blueOverWhite).toBeGreaterThan(0.01);
  expect(blueOverRed).toBeLessThan(0.001);
};

/** Narrows the window and waits for the canvas to follow. */
export const narrowWindow = async (page: Page) => {
  const canvas = page.getByTestId("scene").locator("canvas");
  const width = () => canvas.evaluate((c: HTMLCanvasElement) => c.width);
  const before = await width();
  const size = page.viewportSize()!;
  await page.setViewportSize({ ...size, width: size.width - 40 });
  await expect.poll(width).toBeLessThan(before);
};

/** The largest gap in any channel of any pixel between two screenshots. */
export const pixelGap = async (a: Buffer, b: Buffer): Promise<number> => {
  const [x, y] = await Promise.all([decodePng(a), decodePng(b)]);
  expect([x.width, x.height]).toEqual([y.width, y.height]);
  let most = 0;
  for (let i = 0; i < x.data.length; i += 1) {
    most = Math.max(most, Math.abs(x.data[i] - y.data[i]));
  }
  return most;
};
