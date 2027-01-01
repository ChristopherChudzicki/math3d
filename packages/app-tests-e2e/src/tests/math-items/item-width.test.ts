import { test } from "@/fixtures/users";
import { expect, type Page } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import invariant from "tiny-invariant";
import AppPage from "@/utils/pages/AppPage";
import type ItemSettings from "@/utils/pages/ItemSettings";

const nextFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      }),
  );

const rightEdge = (box: { x: number; width: number } | null) =>
  box ? box.x + box.width : NaN;

const widens = async (item: ItemSettings, focus: () => Promise<void>) => {
  const narrow = await item.root.boundingBox();
  await focus();
  await expect
    .poll(async () => (await item.root.boundingBox())?.width)
    .toBeGreaterThan(narrow?.width ?? Infinity);
};

["Description", "Coordinates"].forEach((field) => {
  test(`Focusing ${field} of an item with a long description doesn't resize it`, async ({
    page,
    prepareScene,
  }) => {
    const description =
      "A description long enough to wrap across several lines of the sidebar";
    const scene = new SceneBuilder();
    scene.folder().point({ description }, "point");
    const key = await prepareScene(scene);
    await page.goto(`/${key}`);
    const item = await new AppPage(page).getUniqueItemSettings({ id: "point" });
    // Measure once the scene has loaded and MathLive's late fonts are in.
    await expect(item.field("Description")).toHaveValue(description);
    await page.evaluate(() => document.fonts.ready);

    const before = await item.root.boundingBox();
    await item.field(field).click();
    await expect(item.field(field)).toBeFocused();
    await nextFrames(page);
    expect(await item.root.boundingBox()).toEqual(before);
  });
});

test("A short description stays narrow and on one line, and a long one wraps", async ({
  page,
  prepareScene,
}) => {
  const long =
    "A description long enough to wrap across several lines of the sidebar";
  const scene = new SceneBuilder();
  const folder = scene.folder();
  folder.point({ description: "Short" }, "short");
  folder.point({ description: long }, "long");
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);
  const app = new AppPage(page);
  const size = async (id: string) => {
    const item = await app.getUniqueItemSettings({ id });
    const description = item.field("Description");
    const field = await description.boundingBox();
    const root = await item.root.boundingBox();
    invariant(field && root);
    const lineHeight = await description.evaluate((el) =>
      parseFloat(getComputedStyle(el).lineHeight),
    );
    return {
      width: field.width,
      height: field.height,
      itemWidth: root.width,
      lineHeight,
    };
  };
  const short = await size("short");
  expect(short.width).toBeLessThan(short.itemWidth / 2);
  expect(short.height).toBeLessThan(2 * short.lineHeight);
  expect((await size("long")).height).toBeGreaterThan(short.height * 1.5);
});

test("The settings button of a widened item opens its settings", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene
    .folder()
    .point(
      { coords: String.raw`\left[${Array(40).fill(1).join("+")},0,0\right]` },
      "point",
    );
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);
  const item = await new AppPage(page).getUniqueItemSettings({ id: "point" });

  await widens(item, () => item.field("Coordinates").click());
  const moreSettings = item.moreSettings();
  await moreSettings.opener().click();
  await expect(moreSettings.root).toBeVisible();
});

test("A widened item narrows again when its field loses focus", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene
    .folder()
    .point(
      { coords: String.raw`\left[${Array(40).fill(1).join("+")},0,0\right]` },
      "point",
    );
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);
  const item = await new AppPage(page).getUniqueItemSettings({ id: "point" });
  const narrow = await item.root.boundingBox();

  await widens(item, () => item.field("Coordinates").click());
  await item.field("Description").click();
  await expect
    .poll(async () => (await item.root.boundingBox())?.width)
    .toBe(narrow?.width);
});

test("A switch with a long name stays in view, and toggles in the widened item", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder().booleanVariable(
    {
      value: {
        type: "assignment",
        lhs: `s_{${"1".repeat(60)}}`,
        rhs: "true",
      },
    },
    "toggle",
  );
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);
  const item = await new AppPage(page).getUniqueItemSettings({ id: "toggle" });

  const toggle = item.root.getByRole("switch");
  await expect(toggle).toBeInViewport({ ratio: 1 });

  await widens(item, () => item.field("Switch name").click());
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
});

test("An implicit surface's sides share a narrow item, and it still widens", async ({
  page,
  prepareScene,
}) => {
  const sum = Array(30).fill("x").join("+");
  const side = (rhs: string) => ({
    type: "function" as const,
    params: ["x", "y", "z"],
    rhs,
  });
  const scene = new SceneBuilder();
  const folder = scene.folder();
  folder.implicitSurface({ lhs: side(sum) }, "long-left");
  folder.implicitSurface({ lhs: side(sum), rhs: side(sum) }, "long-both");
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);
  const app = new AppPage(page);
  const longLeft = await app.getUniqueItemSettings({ id: "long-left" });
  const longBoth = await app.getUniqueItemSettings({ id: "long-both" });
  // Until MathLive lays out the long sides, nothing overflows.
  await Promise.all(
    [
      longLeft.field("Left-hand side"),
      longBoth.field("Left-hand side"),
      longBoth.field("Right-hand side"),
    ].map((field) =>
      expect
        .poll(() =>
          field.locator(".ML__content").evaluate((el) => el.scrollWidth),
        )
        .toBeGreaterThan(200),
    ),
  );

  // The ratio counts what the item clips.
  await expect(longLeft.field("Right-hand side")).toBeInViewport({ ratio: 1 });
  const left = await longLeft.field("Left-hand side").boundingBox();
  const item = await longLeft.root.boundingBox();
  invariant(left && item);
  expect(left.width).toBeGreaterThan(item.width / 2);

  await expect(longBoth.field("Left-hand side")).toBeInViewport({ ratio: 1 });
  await expect(longBoth.field("Right-hand side")).toBeInViewport({ ratio: 1 });
  await widens(longBoth, () => longBoth.field("Right-hand side").click());
});

test("A long range field fits a narrow slider item, and the slider stays usable when it widens", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene
    .folder()
    .variableSlider(
      { range: { type: "array", items: ["0", Array(30).fill(1).join("+")] } },
      "slider",
    );
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);
  const item = await new AppPage(page).getUniqueItemSettings({ id: "slider" });
  const slider = item.root
    .getByRole("group")
    .filter({ has: page.getByRole("slider") });
  const max = item.field("Max");
  // Until MathLive lays out the long max, nothing overflows.
  await expect
    .poll(() => max.locator(".ML__content").evaluate((el) => el.scrollWidth))
    .toBeGreaterThan(200);

  expect(rightEdge(await max.boundingBox())).toBeLessThanOrEqual(
    rightEdge(await item.root.boundingBox()),
  );

  await widens(item, () => max.click());
  expect((await slider.boundingBox())?.width).toBeGreaterThan(60);
});

test("A Camera item with long fields shows Reset while narrow, and still widens", async ({
  page,
  prepareScene,
}) => {
  const sum = Array(30).fill(1).join("+");
  const scene = new SceneBuilder().camera({
    isRotateEnabled: `${sum}>0`,
    position: String.raw`\left[${sum},0,0\right]`,
  });
  scene.folder().point({}, "point");
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);
  const app = new AppPage(page);
  // Loading the scene selects the Main tab, so switch only once it has loaded.
  await app.getUniqueItemSettings({ id: "point" });
  await page.getByRole("tab", { name: "Setup" }).click();
  const item = await app.getUniqueItemSettings({ id: "camera" });
  // Until MathLive lays out the long position, nothing overflows.
  await expect
    .poll(() =>
      item
        .field("Position")
        .locator(".ML__content")
        .evaluate((el) => el.scrollWidth),
    )
    .toBeGreaterThan(200);

  // The ratio counts what the item clips.
  await expect(item.root.getByRole("button", { name: "Reset" })).toBeInViewport(
    { ratio: 1 },
  );

  const position = item.field("Position");
  await widens(item, () => position.click());

  await item.root.getByRole("button", { name: "Reset" }).click();
  await expect(position).toBeFocused();
  await expect(item.root.getByRole("button", { name: "Reset" })).toHaveCount(0);

  // Tabbing back out narrows the item, which must not leave it scrolled
  // sideways. MathLive takes a few presses to give up focus.
  await expect(async () => {
    await page.keyboard.press("Shift+Tab");
    await expect(position).not.toBeFocused({ timeout: 100 });
  }).toPass();
  await expect(
    item.root.locator("label", { hasText: "Position" }),
  ).toBeInViewport({ ratio: 1 });
});
