import { expect } from "@playwright/test";
import invariant from "tiny-invariant";
import { SceneBuilder } from "@math3d/mock-api";
import { test } from "@/fixtures/users";
import { collectPageErrors } from "@/utils/collectPageErrors";
import UserMenu from "@/utils/pages/UserMenu";
import { getByFieldLabel, getItemForm, getLatex } from "@/utils/selectors";
import { coloredShare, expectThreeViewport } from "@/utils/threeViewport";

test("a scene draws with three.js by default, with no renderer pill", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  const key = await prepareScene(new SceneBuilder().json());
  await page.goto(`/${key}`);

  await expectThreeViewport(page);
  await expect(page.getByRole("button", { name: /renderer$/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the menu switches to MathBox and back, and a reload keeps the choice", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  const key = await prepareScene(new SceneBuilder().json());
  await page.goto(`/${key}`);
  await expectThreeViewport(page);
  const menu = new UserMenu(page);
  const scene = page.getByTestId("scene");

  await menu.opener().click();
  await menu.renderer("Legacy (MathBox)").click();
  await expect(scene).toHaveAttribute("data-renderer", "mathbox");
  await page.reload();
  await expect(scene).toHaveAttribute("data-renderer", "mathbox");
  await expect(
    page.getByRole("button", { name: "MathBox renderer" }),
  ).toBeVisible();

  await menu.opener().click();
  await menu.renderer("Default").click();
  await expectThreeViewport(page);
  await page.reload();
  await expectThreeViewport(page);
  expect(errors).toEqual([]);
});

test("a drag in the three.js viewport writes the camera back", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  const key = await prepareScene(new SceneBuilder().json());
  await page.goto(`/${key}?renderer=threejs`);
  await expectThreeViewport(page);
  await page.getByRole("tab", { name: "Setup" }).click();
  const position = getByFieldLabel(
    getItemForm(page, { id: "camera" }),
    "Position",
  );
  await expect.poll(() => position.evaluate(getLatex)).not.toBe("");
  const before = await position.evaluate(getLatex);

  const canvas = page.getByTestId("scene").locator("canvas");
  const box = await canvas.boundingBox();
  invariant(box);
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 100, y + 40, { steps: 10 });
  await page.mouse.up();

  await expect.poll(() => position.evaluate(getLatex)).not.toBe(before);
  expect(errors).toEqual([]);
});

test("a line keeps its pixel width when an axis is rescaled", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  // The camera and the line sit on x = 0, so rescaling x moves nothing: the
  // drawing changes only if the line's width, which runs along x on screen,
  // is scaled with the axis.
  const shareAt = async (xScale: string) => {
    const scene = new SceneBuilder()
      .camera({ position: String.raw`\left[0,-6,2\right]` })
      .axis("x", { scale: xScale });
    scene.folder().line({
      coords: String.raw`\left[\left[0,0,-3\right],\left[0,0,3\right]\right]`,
      width: "20",
    });
    const key = await prepareScene(scene.json());
    await page.goto(`/${key}?renderer=threejs&controls=0`);
    await expectThreeViewport(page);
    return coloredShare(page);
  };

  const full = await shareAt("1");
  const squashed = await shareAt("1/4");

  expect(full).toBeGreaterThan(0.002);
  expect(Math.abs(squashed / full - 1)).toBeLessThan(0.05);
  expect(errors).toEqual([]);
});

test("an axis's ticks keep their pixel length when the axis they run along is rescaled", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  // z's ticks run along y. The camera and the z axis sit on y = 0, so
  // rescaling y changes the drawing only if it stretches the ticks.
  const shareAt = async (yScale: string, ticksVisible: string) => {
    const scene = new SceneBuilder()
      .camera({ position: String.raw`\left[-3,0,0\right]` })
      .axis("y", { scale: yScale })
      .axis("z", {
        color: "#ff0000",
        width: "1/4",
        divisions: "40",
        ticksVisible,
        labelVisible: "false",
      });
    const key = await prepareScene(scene.json());
    await page.goto(`/${key}?renderer=threejs&controls=0`);
    await expectThreeViewport(page);
    return coloredShare(page);
  };

  const line = await shareAt("1", "false");
  const ticks = (await shareAt("1", "true")) - line;
  const squashedTicks = (await shareAt("1/4", "true")) - line;

  expect(ticks).toBeGreaterThan(0.0002);
  expect(Math.abs(squashedTicks / ticks - 1)).toBeLessThan(0.1);
  expect(errors).toEqual([]);
});

test("a point is a disc of MathBox's size, whatever an axis's scale", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  // The axes' default range maps 5 units to 1 view unit, so the point is at
  // view depth 1, where MathBox draws a disc 1.2 × size across.
  const size = 30;
  const shareAt = async (xScale: string) => {
    // No axes or grid: the y axis points at the camera and the xy grid is
    // edge-on, so both would cross the disc.
    const scene = new SceneBuilder()
      .camera({ position: String.raw`\left[0,-5,0\right]` })
      .axis("x", { scale: xScale, visible: false })
      .axis("y", { visible: false })
      .axis("z", { visible: false })
      .grid("xy", { visible: false });
    scene
      .folder()
      .point({ coords: String.raw`\left[0,0,0\right]`, size: String(size) });
    const key = await prepareScene(scene.json());
    await page.goto(`/${key}?renderer=threejs&controls=0`);
    await expectThreeViewport(page);
    return coloredShare(page);
  };

  const full = await shareAt("1");
  const squashed = await shareAt("1/4");

  const box = await page.getByTestId("scene").boundingBox();
  invariant(box);
  // The antialiased rim adds about a pixel to the colored radius.
  const disc = Math.PI * (0.6 * size + 1) ** 2;
  expect(Math.abs(full / (disc / (box.width * box.height)) - 1)).toBeLessThan(
    0.1,
  );
  expect(Math.abs(squashed / full - 1)).toBeLessThan(0.05);
  expect(errors).toEqual([]);
});

// The camera looks slightly down, so +z runs behind it and -z ahead of it.
// Each line runs off the screen, so a far end at 1000 and one at 1e16 leave
// the same part on screen. The "in front of" case fails if the cut always
// interpolates from the end in front of the plane.
[
  {
    farEnd: "behind",
    coords: (far: string) =>
      String.raw`\left[\left[0,0,0\right],\left[0,0,${far}\right]\right]`,
  },
  {
    farEnd: "in front of",
    coords: (far: string) =>
      String.raw`\left[\left[0,0,100\right],\left[0,0,-${far}\right]\right]`,
  },
].forEach(({ farEnd, coords }) => {
  test(`a line crossing the near plane draws its visible part when its end ${farEnd} the plane is very far away`, async ({
    page,
    prepareScene,
  }) => {
    const errors = collectPageErrors(page);
    const shareAt = async (far: string) => {
      const scene = new SceneBuilder()
        .camera({ position: String.raw`\left[0,-6,2\right]` })
        .axis("z", { visible: false });
      scene.folder().line({ coords: coords(far), width: "10" });
      const key = await prepareScene(scene.json());
      await page.goto(`/${key}?renderer=threejs&controls=0`);
      await expectThreeViewport(page);
      return coloredShare(page);
    };

    const reference = await shareAt("1000");
    const far = await shareAt("10^{16}");

    expect(reference).toBeGreaterThan(0.002);
    expect(Math.abs(far / reference - 1)).toBeLessThan(0.05);
    expect(errors).toEqual([]);
  });
});
