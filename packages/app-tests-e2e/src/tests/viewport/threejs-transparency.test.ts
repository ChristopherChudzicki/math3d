import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { SceneBuilder } from "@math3d/mock-api";
import { test } from "@/fixtures/users";
import type { Fixtures } from "@/fixtures/users";
import { collectPageErrors } from "@/utils/collectPageErrors";
import { expectThreeViewport } from "@/utils/threeViewport";
import ItemSettings from "@/utils/pages/ItemSettings";
import {
  FRONT_OVER_BACK_COLOR,
  LONE_PLANE_COLOR,
  PAIR_OVER_RED_COLOR,
  RED_OVER_BLUE_COLOR,
  THREE_LAYERS_COLOR,
  TOUCHING_COLOR,
  TRANSLUCENT_PAIR_COLOR,
  blueOver,
  blueOverRedAt,
  coincidentPairOverGreen,
  coincidentPlanes,
  crossing,
  expectExactCrossing,
  hiddenPairOverRed,
  expectRedToHideBlue,
  expectDifferentColor,
  expectSameColor,
  frontHalfOverBack,
  frontOverBack,
  frontOverBackBehindOrthographic,
  frontOverBackFarAway,
  frontOverBackNear,
  frontOverBackTouching,
  underRed,
  lonePlane,
  narrowWindow,
  opaqueAmongAxes,
  threeLayers,
  overlapColor,
  pixelGap,
  redOverBlue,
  redOverGreen,
  sharesOnce,
  translucentPair,
} from "@/utils/threeTransparency";

const canvas = (page: Page) => page.getByTestId("scene").locator("canvas");

test("three.js with ?oit=0 draws in MathBox's order, which decides what a translucent item hides", async ({
  page,
  prepareScene,
}) => {
  // It loads two scenes.
  test.slow();
  const errors = collectPageErrors(page);
  const overlapWith = async (first: "blue" | "red") => {
    const key = await prepareScene(translucentPair(first).json());
    await page.goto(`/${key}?renderer=threejs&controls=0&oit=0`);
    await expectThreeViewport(page);
    await expect(canvas(page)).toHaveAttribute("data-backend", "webgl2");
    await expect(canvas(page)).toHaveAttribute("data-transparency", "ordered");
    return overlapColor(page);
  };

  // Drawn first, the blue plane hides the red one behind it.
  expectSameColor(await overlapWith("blue"), LONE_PLANE_COLOR);
  expectSameColor(await overlapWith("red"), TRANSLUCENT_PAIR_COLOR);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 blends two translucent items alike in either draw order", async ({
  page,
  prepareScene,
}) => {
  // It loads two scenes.
  test.slow();
  const errors = collectPageErrors(page);
  const overlapWith = async (first: "blue" | "red") => {
    const key = await prepareScene(translucentPair(first).json());
    await page.goto(`/${key}?renderer=threejs&controls=0`);
    await expectThreeViewport(page);
    await expect(canvas(page)).toHaveAttribute("data-backend", "webgl2");
    await expect(canvas(page)).toHaveAttribute("data-transparency", "oit");
    return overlapColor(page);
  };

  const blueFirst = await overlapWith("blue");
  const redFirst = await overlapWith("red");
  expectSameColor(redFirst, blueFirst);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 is antialiased", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  const key = await prepareScene(redOverBlue().json());
  await page.goto(`/${key}?renderer=threejs&controls=0`);

  await expectThreeViewport(page);
  await expect(canvas(page)).toHaveAttribute("data-transparency", "oit");
  // Without MSAA the red plane's edge is a staircase of plain red pixels.
  const { redIntoWhite } = await sharesOnce(page, "red");
  expect(redIntoWhite).toBeGreaterThan(0.0005);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 tests depth, also after a resize", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  const key = await prepareScene(redOverBlue().json());
  await page.goto(`/${key}?renderer=threejs&controls=0`);

  await expectThreeViewport(page);
  await expectRedToHideBlue(page);
  await narrowWindow(page);
  await expectRedToHideBlue(page);
  expect(errors).toEqual([]);
});

test("three.js on WebGL2 without per-attachment blending draws in MathBox's order and says why", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  const infos: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "info") infos.push(message.text());
  });
  await page.addInitScript(() => {
    const { getExtension } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.getExtension = function withoutIndexed(
      this: WebGL2RenderingContext,
      name: string,
    ) {
      return name === "OES_draw_buffers_indexed"
        ? null
        : Reflect.apply(getExtension, this, [name]);
    };
  });
  const key = await prepareScene(translucentPair("blue").json());
  await page.goto(`/${key}?renderer=threejs&controls=0`);

  await expectThreeViewport(page);
  await expect(canvas(page)).toHaveAttribute("data-transparency", "ordered");
  // The translucent plane is drawn, which the OIT pass couldn't do here.
  await sharesOnce(page, "blueOverWhite");
  expect(infos.join("\n")).toContain("OES_draw_buffers_indexed is missing");
  expect(errors).toEqual([]);
});

/** Opens `scene` on WebGL2 and waits until `transparency` has drawn it. */
const openOnWebGL2 = async (
  page: Page,
  prepareScene: Fixtures["prepareScene"],
  scene: SceneBuilder,
  transparency: "oit" | "blend",
) => {
  const key = await prepareScene(scene.json());
  const query = transparency === "blend" ? "&oit=blend" : "";
  await page.goto(`/${key}?renderer=threejs&controls=0${query}`);
  await expectThreeViewport(page);
  await expect(canvas(page)).toHaveAttribute("data-backend", "webgl2");
  await expect(canvas(page)).toHaveAttribute("data-transparency", transparency);
};

test("three.js order-independent transparency on WebGL2 composites the nearer of two translucent layers exactly", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  await openOnWebGL2(page, prepareScene, frontOverBack(), "oit");
  expectSameColor(await overlapColor(page), FRONT_OVER_BACK_COLOR);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 ignores zIndex in finding the nearer translucent layer", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  await openOnWebGL2(page, prepareScene, frontOverBack({ zIndex: "1" }), "oit");
  expectSameColor(await overlapColor(page), FRONT_OVER_BACK_COLOR);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 composites two layers exactly far outside the axes' box", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  await openOnWebGL2(page, prepareScene, frontOverBackFarAway(), "oit");
  expectSameColor(await overlapColor(page), FRONT_OVER_BACK_COLOR);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 composites two layers exactly behind an orthographic camera", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  await openOnWebGL2(
    page,
    prepareScene,
    frontOverBackBehindOrthographic(),
    "oit",
  );
  expectSameColor(await overlapColor(page), FRONT_OVER_BACK_COLOR);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 composites two layers 0.0002 scene radii apart exactly in an orthographic view", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  // Its eye sits at the scene's point farthest behind the camera; at the
  // near plane, 10⁴ back, the record couldn't tell these layers apart.
  await openOnWebGL2(
    page,
    prepareScene,
    frontOverBackNear().camera({ isOrthographic: "true" }),
    "oit",
  );
  expectSameColor(await overlapColor(page), FRONT_OVER_BACK_COLOR);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 mixes two layers evenly where they nearly touch", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  await openOnWebGL2(page, prepareScene, frontOverBackTouching(), "oit");
  expectSameColor(await overlapColor(page), TOUCHING_COLOR);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 composites two crossing layers exactly close to where they cross", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  await openOnWebGL2(page, prepareScene, crossing(), "oit");
  await expectExactCrossing(page);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 composites an item in front of a coincident one with a negative zBias", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  await openOnWebGL2(
    page,
    prepareScene,
    coincidentPlanes({ blue: 0, red: -1 }),
    "oit",
  );
  expectSameColor(await overlapColor(page), FRONT_OVER_BACK_COLOR);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 composites the item with a zBias over the blend of a coincident one and one behind", async ({
  page,
  prepareScene,
}) => {
  // It loads two scenes.
  test.slow();
  const errors = collectPageErrors(page);
  await openOnWebGL2(page, prepareScene, redOverGreen(), "blend");
  const blended = await overlapColor(page);
  await openOnWebGL2(page, prepareScene, coincidentPairOverGreen(), "oit");
  // With a step under a zone, part of the red plane stays in the front
  // layer, over the green one instead of blended with it.
  expectSameColor(await overlapColor(page), blueOver(blended));
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 composites a zBias of 2 in front of a coincident zBias of 1", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  await openOnWebGL2(
    page,
    prepareScene,
    coincidentPlanes({ blue: 1, red: 2 }),
    "oit",
  );
  expectSameColor(await overlapColor(page), RED_OVER_BLUE_COLOR);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 weighs two layers within the zone behind the nearest alike", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  await openOnWebGL2(page, prepareScene, threeLayers(), "oit");
  // A limit, not a goal: the three share the front layer, mostly, where the
  // third weighs as much as the second. Nothing else fails for a thinner zone.
  expectSameColor(await overlapColor(page), THREE_LAYERS_COLOR);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 reads the nearest depth at each pixel's own place", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  await openOnWebGL2(page, prepareScene, frontHalfOverBack(), "oit");
  // Just inside the blue plane's edge: a lookup mirrored top to bottom reads
  // the half where only red is.
  expectSameColor(await overlapColor(page, 0.08), FRONT_OVER_BACK_COLOR);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 draws a nearly opaque layer as an opaque one", async ({
  page,
  prepareScene,
}) => {
  // It loads two scenes.
  test.slow();
  const errors = collectPageErrors(page);
  await openOnWebGL2(page, prepareScene, blueOverRedAt("0.99999"), "oit");
  const nearlyOpaque = await overlapColor(page);
  await openOnWebGL2(page, prepareScene, blueOverRedAt("1"), "oit");
  expectSameColor(nearlyOpaque, await overlapColor(page));
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 draws a lone translucent layer at its own alpha", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  await openOnWebGL2(page, prepareScene, lonePlane(), "oit");
  expectSameColor(await overlapColor(page), LONE_PLANE_COLOR);
  expect(errors).toEqual([]);
});

test("three.js with ?oit=blend on WebGL2 blends two translucent layers in one draw", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  await openOnWebGL2(page, prepareScene, frontOverBack(), "blend");
  // The blend weighs each layer by its depth: the front one is not
  // composited over the back one as it is by default.
  expectDifferentColor(await overlapColor(page), FRONT_OVER_BACK_COLOR);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 draws a scene with nothing translucent as its composite would", async ({
  page,
  prepareScene,
}) => {
  // It loads two scenes.
  test.slow();
  const errors = collectPageErrors(page);
  const viewport = page.getByTestId("scene");
  await openOnWebGL2(page, prepareScene, opaqueAmongAxes(), "oit");
  const direct = await viewport.screenshot();
  // A translucent plane that no pixel shows still takes the composite.
  await openOnWebGL2(page, prepareScene, opaqueAmongAxes(underRed()), "oit");
  const composited = await viewport.screenshot();
  // On WebGL2 the two resolve antialiased edges up to one level apart.
  expect(await pixelGap(direct, composited)).toBeLessThan(3);
  expect(errors).toEqual([]);
});

test("three.js order-independent transparency on WebGL2 follows a scene's only translucent items as they are shown and hidden", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  const key = await prepareScene(
    opaqueAmongAxes(...hiddenPairOverRed()).json(),
  );
  await page.goto(`/${key}?renderer=threejs`);
  await expectThreeViewport(page);
  await expect(canvas(page)).toHaveAttribute("data-transparency", "oit");
  // The editor's items overlap the viewport's box, and their icons redraw.
  const shot = () =>
    page.getByTestId("scene").screenshot({ mask: [page.getByRole("form")] });
  const hidden = await shot();
  const toggle = (description: string) =>
    ItemSettings.getUniqueItemSettings(page, { description }).then((item) =>
      item.root.getByRole("button", { name: "Show Graphic" }),
    );
  const [blue, green] = [
    await toggle("blue plane"),
    await toggle("green plane"),
  ];
  const toggleAll = async () => {
    await blue.click();
    await green.click();
  };

  await toggleAll();
  // Drawn in order, the green plane would cover the blue one.
  await expect(async () =>
    expectSameColor(await overlapColor(page), PAIR_OVER_RED_COLOR),
  ).toPass();
  await toggleAll();
  // Only the direct path redraws `hidden` exactly on WebGL2: 0 shows it's back.
  await expect.poll(async () => pixelGap(hidden, await shot())).toBe(0);
  expect(errors).toEqual([]);
});
