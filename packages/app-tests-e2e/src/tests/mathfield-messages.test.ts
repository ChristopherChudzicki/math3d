import { expect, type Locator, type Page } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import invariant from "tiny-invariant";
import { test, type Fixtures } from "@/fixtures/users";
import { focusEmptyCoords } from "@/utils/mathfield";
import AppPage from "@/utils/pages/AppPage";
import { getByFieldLabel } from "@/utils/selectors";

/**
 * Drags the mouse from the start of `message` to `to`, an offset from its bottom
 * right corner, and returns the page's selected text. Math is not in it: a
 * `<math-span>` draws in a shadow root, and Firefox then returns no text at
 * all. The press is held long enough that on an item it would start dragging
 * the item.
 */
const dragFromStart = async (
  page: Page,
  message: Locator,
  to: { x: number; y: number },
) => {
  // Measure it once it has finished opening.
  await message.hover();
  const box = await message.boundingBox();
  if (!box) throw new Error("The message isn't shown.");
  await page.mouse.move(box.x + 6, box.y + 14);
  await page.mouse.down();
  await page.waitForTimeout(300);
  await page.mouse.move(box.x + box.width + to.x, box.y + box.height + to.y, {
    steps: 5,
  });
  await page.mouse.up();
  return page.evaluate(() => String(window.getSelection()));
};

/** A point's More Settings popover, with focus in its Z-Bias. */
const focusZBias = async (
  page: Page,
  prepareScene: Fixtures["prepareScene"],
) => {
  const scene = new SceneBuilder();
  scene.folder().point({}, "the_point");
  await page.goto(`/${await prepareScene(scene.json())}`);
  const item = await new AppPage(page).getUniqueItemSettings({
    id: "the_point",
  });
  const settings = item.moreSettings();
  await settings.opener().click();
  const zBias = getByFieldLabel(settings.root, "Z-Bias", { exact: true });
  await zBias.click();
  await expect(zBias).toBeFocused();
  return { settings, zBias };
};

const getNotice = (page: Page) => page.getByRole("dialog", { name: "Notice" });

test("A field's error tooltip stays open while it is selected, and closes once focus leaves it", async ({
  page,
  prepareScene,
}) => {
  await focusEmptyCoords(page, prepareScene);
  await page.keyboard.type("q+w");
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip).toHaveText(/^Undefined symbols/);

  await dragFromStart(page, tooltip, { x: -3, y: -12 });
  await expect(tooltip).toBeVisible();

  await page.getByLabel("Description").last().click();
  await expect(tooltip).toBeHidden();
});

test("A field's error tooltip copies as one line, math included", async ({
  page,
  prepareScene,
  browserName,
}) => {
  await focusEmptyCoords(page, prepareScene);
  await page.keyboard.type("q+w");
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip).toHaveText(/^Undefined symbols/);

  await dragFromStart(page, tooltip, { x: -3, y: -12 });
  await page.keyboard.press("ControlOrMeta+c");

  const description = page.getByLabel("Description").last();
  await description.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+v");
  // Firefox breaks the line after each piece of math: a limit, not a goal.
  await expect(description).toHaveValue(
    browserName === "firefox"
      ? "Undefined symbols q\n, w"
      : "Undefined symbols q, w",
  );
});

test("A field's notice doesn't stay behind when focus moves to the error tooltip", async ({
  page,
  prepareScene,
}) => {
  await focusEmptyCoords(page, prepareScene);
  await page.keyboard.type("q'");
  await expect(getNotice(page)).toBeVisible();

  await page.getByRole("tooltip").click();

  await expect(getNotice(page)).toBeHidden();
});

test("Escape on a clicked error tooltip closes the popover around its field", async ({
  page,
  prepareScene,
}) => {
  const { settings } = await focusZBias(page, prepareScene);
  await page.keyboard.type("q");
  const tooltip = page.getByRole("tooltip");
  await tooltip.click();
  await expect(tooltip).toBeFocused();

  await page.keyboard.press("Escape");

  await expect(settings.root).toBeHidden();
  await expect(settings.opener()).toBeFocused();
});

test("A notice in a settings popover can be selected, and Escape goes back to its field", async ({
  page,
  prepareScene,
}) => {
  const { settings, zBias } = await focusZBias(page, prepareScene);
  await page.keyboard.press("'");
  const text = getNotice(page).getByText(/^Primes/);

  const selected = await dragFromStart(page, text, { x: -3, y: -12 });
  expect(selected).toMatch(/^\w+ aren’t supported/);
  await expect(getNotice(page)).toBeVisible();
  await expect(settings.root).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(getNotice(page)).toBeHidden();
  await expect(zBias).toBeFocused();
  await expect(settings.root).toBeVisible();
});

test("A drag from a notice that ends off it leaves it and the popover open", async ({
  page,
  prepareScene,
}) => {
  const { settings } = await focusZBias(page, prepareScene);
  await page.keyboard.press("'");

  const text = getNotice(page).getByText(/^Primes/);
  await dragFromStart(page, text, { x: 90, y: 60 });
  // Longer than either takes to close.
  await page.waitForTimeout(500);

  await expect(getNotice(page)).toBeVisible();
  await expect(settings.root).toBeVisible();
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  /**
   * Waits for MathLive's keyboard. As it opens, the focused field loses focus
   * for a moment, which would close a notice.
   */
  const waitForKeyboard = async (page: Page) => {
    await expect(page.locator(".ML__keyboard")).toBeVisible();
    await page.waitForTimeout(400);
  };

  const messages = [
    { name: "an error tooltip", key: "q", role: "tooltip" },
    { name: "a notice", key: "'", role: "dialog" },
  ] as const;
  messages.forEach(({ name, key, role }) => {
    test(`A tap on ${name} leaves it open`, async ({ page, prepareScene }) => {
      await focusEmptyCoords(page, prepareScene);
      // With its keyboard up, MathLive fires a blur of its own on the tap.
      await waitForKeyboard(page);
      await page.keyboard.press(key);
      const message = page.getByRole(role);

      await message.tap();
      // Longer than it takes to close.
      await page.waitForTimeout(500);

      await expect(message).toBeVisible();
    });
  });

  test("A tap on a notice leaves the settings popover open, and one outside then closes it", async ({
    page,
    prepareScene,
  }) => {
    const { settings } = await focusZBias(page, prepareScene);
    await waitForKeyboard(page);
    await page.keyboard.press("'");

    await getNotice(page)
      .getByText(/^Primes/)
      .tap();
    // Longer than either takes to close.
    await page.waitForTimeout(500);
    await expect(getNotice(page)).toBeVisible();
    await expect(settings.root).toBeVisible();

    const size = page.viewportSize();
    invariant(size, "The page has a fixed viewport.");
    await page.touchscreen.tap(size.width - 60, size.height / 2);
    await expect(settings.root).toBeHidden();
  });
});
