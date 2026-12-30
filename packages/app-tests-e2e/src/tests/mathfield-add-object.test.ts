import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import { test } from "@/fixtures/users";
import AppPage from "@/utils/pages/AppPage";
import { getLatex } from "@/utils/selectors";

const addObject = async (page: Page, label: string) => {
  await page.getByRole("button", { name: "Add Object", exact: true }).click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
};

const settingsOf = (page: Page, description: string) =>
  new AppPage(page).getUniqueItemSettings({ description });

/** A folder of `count` points, enough to scroll the list. */
const manyPoints = (count: number) => {
  const scene = new SceneBuilder();
  const folder = scene.folder();
  for (let i = 0; i < count; i += 1) folder.point({ description: `A${i}` });
  return scene;
};

["Main", "Setup"].forEach((tab) => {
  test(`Typing right after adding from the ${tab} tab replaces the default`, async ({
    page,
    prepareScene,
  }) => {
    const scene = new SceneBuilder();
    scene.folder();
    await page.goto(`/${await prepareScene(scene.json())}`);
    await page.getByRole("tab", { name: tab }).click();

    await addObject(page, "Point");
    // No wait before typing, as when a person types ahead.
    await page.keyboard.type("[1,2,3]", { delay: 40 });

    const coords = (await settingsOf(page, "Point")).field("Coordinates");
    await expect
      .poll(() => coords.evaluate(getLatex))
      .toBe(String.raw`\left\lbrack1,2,3\right\rbrack`);
  });
});

test("A new object's default is highlighted, to show that typing replaces it", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder();
  await page.goto(`/${await prepareScene(scene.json())}`);

  await addObject(page, "Point");

  const coords = (await settingsOf(page, "Point")).field("Coordinates");
  // WebKit draws the highlight as two boxes.
  await expect(coords.locator(".ML__selection").first()).toBeVisible();
});

test("An object added to a collapsed folder is in view once the folder opens", async ({
  page,
  prepareScene,
}) => {
  const scene = manyPoints(8);
  const last = scene.folder({ isCollapsed: "true" });
  for (let i = 0; i < 8; i += 1) last.point({ description: `B${i}` });
  await page.goto(`/${await prepareScene(scene.json())}`);

  // Its first field is far above its last.
  await addObject(page, "Implicit Surface");

  const { root } = await settingsOf(page, "Implicit Surface");
  await expect(root).toBeInViewport({ ratio: 1 });
});

const toggleButton = (page: Page) => page.getByTestId("toggle-keyboard-button");

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (!found) throw new Error("Expected the element to be drawn");
  return { ...found, bottom: found.y + found.height };
};

test("Closing the math keyboard leaves the list where it was scrolled to", async ({
  page,
  prepareScene,
}) => {
  await page.goto(`/${await prepareScene(manyPoints(12).json())}`);
  const first = (await settingsOf(page, "A0")).root;
  await addObject(page, "Point");
  await toggleButton(page).click();
  await expect(page.locator(".ML__keyboard .MLK__plate")).toBeInViewport();

  await page.getByRole("tabpanel", { name: "Main" }).hover();
  await page.mouse.wheel(0, -5000);
  await expect(first).toBeInViewport();
  await toggleButton(page).click();

  await expect(page.locator(".ML__keyboard .MLK__plate")).not.toBeInViewport();
  await expect(first).toBeInViewport();
});

test.describe("On a phone", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true });

  test.beforeEach(async ({ page, prepareScene }) => {
    await page.goto(`/${await prepareScene(manyPoints(12).json())}`);
    await addObject(page, "Point");
    await expect(page.locator(".ML__keyboard .MLK__plate")).toBeInViewport();
  });

  test("a new object is above the math keyboard and its button", async ({
    page,
  }) => {
    const { root } = await settingsOf(page, "Point");
    // The button sits on top of the open keyboard.
    await expect(async () => {
      const button = await box(toggleButton(page));
      expect((await box(root)).bottom).toBeLessThanOrEqual(button.y);
    }).toPass({ timeout: 5000 });
  });

  test("a field's error is above the math keyboard's button", async ({
    page,
  }) => {
    await page.keyboard.type("7");
    const error = page.getByRole("tooltip");
    await expect(error).toBeVisible();
    await expect(async () => {
      const button = await box(toggleButton(page));
      expect((await box(error)).bottom).toBeLessThanOrEqual(button.y);
    }).toPass({ timeout: 5000 });
  });

  test("scrolling past the end of the list doesn't scroll the page", async ({
    page,
  }) => {
    await page.getByRole("tabpanel", { name: "Main" }).hover();
    // A wheel scrolls the page only from a gesture that begins at the end.
    await page.mouse.wheel(0, 5000);
    await page.waitForTimeout(500);
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
});
