import { expect, type Locator, type Page } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import { test } from "@/fixtures/users";
import { focusEmptyCoords } from "@/utils/mathfield";
import AppPage from "@/utils/pages/AppPage";
import { getByFieldLabel } from "@/utils/selectors";

/**
 * Selects some of `message`'s first line with the mouse, and returns it. The
 * press is held long enough that on an item it would start dragging the item.
 */
const selectSome = async (page: Page, message: Locator) => {
  // Measure it once it has finished opening.
  await message.hover();
  const box = await message.boundingBox();
  if (!box) throw new Error("The message isn't shown.");
  const y = box.y + Math.min(box.height / 2, 14);
  await page.mouse.move(box.x + 14, y);
  await page.mouse.down();
  await page.waitForTimeout(300);
  await page.mouse.move(box.x + 60, y, { steps: 5 });
  await page.mouse.up();
  return page.evaluate(() => String(window.getSelection()));
};

/** Passes the time a notice stays open by itself, then waits out its fade. */
const outlastTimers = async (page: Page) => {
  await page.clock.fastForward(10_000);
  await page.waitForTimeout(500);
};

test("A field's error tooltip can be selected, and closes once focus leaves it", async ({
  page,
  prepareScene,
}) => {
  await focusEmptyCoords(page, prepareScene);
  await page.keyboard.type("q+w");
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip).toHaveText(/^Undefined symbols/);

  expect(await selectSome(page, tooltip)).toMatch(/\w{3}/);
  await expect(tooltip).toBeVisible();

  await page.getByLabel("Description").last().click();
  await expect(tooltip).toBeHidden();
});

test("An error tooltip doesn't stay behind when focus leaves by way of a notice", async ({
  page,
  prepareScene,
}) => {
  await focusEmptyCoords(page, prepareScene);
  await page.keyboard.type("q'");
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip).toBeVisible();

  await page
    .getByRole("dialog", { name: "Notice" })
    .getByText(/^Primes/)
    .click();
  await page.getByLabel("Description").last().click();

  await expect(tooltip).toBeHidden();
});

test("A clicked notice outlasts its timer, and closes once focus leaves it", async ({
  page,
  prepareScene,
}) => {
  await page.clock.install();
  await focusEmptyCoords(page, prepareScene);
  await page.keyboard.press("'");
  const notice = page.getByRole("dialog", { name: "Notice" });
  await notice.getByText(/^Primes/).click();

  // Hovering pauses the timer.
  await page.mouse.move(0, 0);
  await outlastTimers(page);
  await expect(notice).toBeVisible();

  await page.getByLabel("Description").last().click();
  await expect(notice).toBeHidden();
});

test("A notice in a settings popover can be selected, and Escape closes only the notice", async ({
  page,
  prepareScene,
}) => {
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
  await page.keyboard.press("'");
  const notice = page.getByRole("dialog", { name: "Notice" });

  expect(await selectSome(page, notice.getByText(/^Primes/))).toMatch(/\w{3}/);
  await expect(notice).toBeVisible();
  await expect(settings.root).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(notice).toBeHidden();
  await expect(settings.root).toBeVisible();
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  const messages = [
    { name: "an error tooltip", key: "q", role: "tooltip" },
    { name: "a notice", key: "'", role: "dialog" },
  ] as const;
  messages.forEach(({ name, key, role }) => {
    test(`A tap on ${name} leaves it open`, async ({ page, prepareScene }) => {
      await page.clock.install();
      await focusEmptyCoords(page, prepareScene);
      // With its keyboard up, MathLive fires a blur of its own on the tap.
      await expect(page.locator(".ML__keyboard")).toBeVisible();
      await page.keyboard.press(key);
      const message = page.getByRole(role);

      await message.tap();

      await outlastTimers(page);
      await expect(message).toBeVisible();
    });
  });
});
