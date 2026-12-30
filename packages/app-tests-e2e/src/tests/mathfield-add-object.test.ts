import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import { test } from "@/fixtures/users";
import {
  addObject,
  box,
  keyboardToggle,
  manyPoints,
  mathKeyboard,
  settingsOf,
} from "@/utils/addObject";
import { getLatex } from "@/utils/selectors";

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

// Choosing here removes the button that opened the menu, since it is only on the
// selected object.
test("Typing right after adding below an object replaces the default", async ({
  page,
  prepareScene,
}) => {
  await page.goto(`/${await prepareScene(manyPoints(2).json())}`);
  await (await settingsOf(page, "A0")).field("Coordinates").click();

  await addObject(page, "Vector", "Add object after A0");
  await page.keyboard.type("[1,2,3]", { delay: 40 });

  const components = (await settingsOf(page, "Vector")).field("Components");
  await expect
    .poll(() => components.evaluate(getLatex))
    .toBe(String.raw`\left\lbrack1,2,3\right\rbrack`);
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

test.describe("On a phone", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true });

  test.beforeEach(async ({ page, prepareScene }) => {
    await page.goto(`/${await prepareScene(manyPoints(12).json())}`);
    await addObject(page, "Point");
    await expect(mathKeyboard(page)).toBeInViewport();
  });

  test("a new object is above the math keyboard's button", async ({ page }) => {
    const { root } = await settingsOf(page, "Point");
    // The keyboard's button sits on top of the open keyboard.
    await expect(async () => {
      const button = await box(keyboardToggle(page));
      expect((await box(root)).bottom).toBeLessThanOrEqual(button.y);
    }).toPass({ timeout: 5000 });
  });

  test("the math keyboard's button doesn't cover the add menu", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Add Object", exact: true }).click();
    const last = page.getByRole("menuitem", { name: "Folder" });
    await last.scrollIntoViewIfNeeded();

    // Fails if anything else would take the click.
    await last.click({ position: { x: 20, y: 10 } });

    await expect(
      page.getByRole("form", { name: "Settings for Folder" }),
    ).toHaveCount(2);
  });

  test("a field's error is above the math keyboard's button", async ({
    page,
  }) => {
    await page.keyboard.type("7");
    const error = page.getByRole("tooltip");
    await expect(error).toBeVisible();
    await expect(async () => {
      const button = await box(keyboardToggle(page));
      expect((await box(error)).bottom).toBeLessThanOrEqual(button.y);
    }).toPass({ timeout: 5000 });
  });
});
