import type { Locator, Page } from "@playwright/test";
import { test } from "@/fixtures/users";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import AppPage from "@/utils/pages/AppPage";
import { getByFieldLabel, getLatex } from "@/utils/selectors";
import type ItemSettings from "@/utils/pages/ItemSettings";

const ITEM_ID = "the_item";

const makeScene = () => {
  const scene = new SceneBuilder();
  scene.folder().point({}, ITEM_ID);
  return scene;
};

/** Opens the item's settings and focuses its emptied Z-Bias field. */
const focusEmptySettingsField = async (
  page: Page,
  sceneKey: string,
  press: (locator: Locator) => Promise<void>,
) => {
  await page.goto(`/${sceneKey}`);
  const app = new AppPage(page);
  const item = await app.getUniqueItemSettings({ id: ITEM_ID });
  const moreSettings = item.moreSettings();
  await moreSettings.opener().click();
  const zBias = getByFieldLabel(moreSettings.root, "Z-Bias", { exact: true });
  await press(zBias);
  await expect(zBias).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  return { moreSettings, zBias };
};

const typeOnVirtualKeyboard = async (
  page: Page,
  press: (locator: Locator) => Promise<void>,
) => {
  const keyboard = page.locator(".ML__keyboard");
  await expect(keyboard).toBeVisible();
  await press(keyboard.getByLabel("7", { exact: true }));
  await press(keyboard.getByLabel("+", { exact: true }));
  await press(keyboard.getByLabel("2", { exact: true }));
};

const expectTypedIntoOpenPopover = async (
  moreSettings: ReturnType<ItemSettings["moreSettings"]>,
  zBias: Locator,
) => {
  await expect(moreSettings.root).toBeVisible();
  await expect(zBias).toBeFocused();
  await expect.poll(() => zBias.evaluate(getLatex)).toBe("7+2");
};

test("Typing into a settings popover with the virtual keyboard", async ({
  page,
  prepareScene,
}) => {
  const key = await prepareScene(makeScene());
  const click = (locator: Locator) => locator.click();
  const { moreSettings, zBias } = await focusEmptySettingsField(
    page,
    key,
    click,
  );

  await page.getByRole("button", { name: "Enable math keyboard" }).click();
  await typeOnVirtualKeyboard(page, click);

  await expectTypedIntoOpenPopover(moreSettings, zBias);
  await moreSettings.root.getByRole("button", { name: "Close" }).click();
  await expect(moreSettings.opener()).toBeFocused();
});

test("Turning on the keyboard from a popover focuses a field in that popover", async ({
  page,
  prepareScene,
}) => {
  const key = await prepareScene(makeScene());
  await page.goto(`/${key}`);
  const app = new AppPage(page);
  const item = await app.getUniqueItemSettings({ id: ITEM_ID });
  const moreSettings = item.moreSettings();
  await moreSettings.opener().click();
  await expect(
    moreSettings.root.getByRole("button", { name: "Close" }),
  ).toBeFocused();

  await page.getByRole("button", { name: "Enable math keyboard" }).click();

  await expect(moreSettings.root).toBeVisible();
  await expect(moreSettings.root.locator("math-field").first()).toBeFocused();
});

test.describe("in a short window", () => {
  // Short enough that the keyboard covers a surface's Z-Bias, so MathLive
  // scrolls the page on the first key and the popover's button leaves the
  // window.
  test.use({ viewport: { width: 1280, height: 720 } });

  test("Typing and clicking in a settings popover whose button has scrolled out of view", async ({
    page,
    prepareScene,
  }) => {
    const scene = new SceneBuilder();
    scene.folder().explicitSurface({}, ITEM_ID);
    const key = await prepareScene(scene);
    const { moreSettings, zBias } = await focusEmptySettingsField(
      page,
      key,
      (locator) => locator.click(),
    );
    await page.getByRole("button", { name: "Enable math keyboard" }).click();
    // MathLive scrolls a field clear of the keyboard as it is at that moment,
    // so let it finish sliding in.
    await page
      .locator(".ML__keyboard")
      .evaluate((el) =>
        Promise.all(
          el.getAnimations({ subtree: true }).map((slide) => slide.finished),
        ),
      );

    await page.keyboard.type("12");

    await expect(moreSettings.root).toBeVisible();
    await expect(zBias).toBeFocused();
    await expect.poll(() => zBias.evaluate(getLatex)).toBe("12");
    await expect(moreSettings.opener()).not.toBeInViewport();

    const shaded = moreSettings.root.getByRole("switch", { name: "Shaded" });
    await expect(shaded).toBeChecked();
    await shaded.click();
    await expect(shaded).not.toBeChecked();
  });
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  test("Typing into a settings popover with the virtual keyboard", async ({
    page,
    prepareScene,
  }) => {
    const key = await prepareScene(makeScene());
    const tap = (locator: Locator) => locator.tap();
    // On touch screens, MathLive shows its keyboard when a field is focused.
    const { moreSettings, zBias } = await focusEmptySettingsField(
      page,
      key,
      tap,
    );

    await typeOnVirtualKeyboard(page, tap);

    await expectTypedIntoOpenPopover(moreSettings, zBias);
  });
});
