import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { test } from "@/fixtures/users";
import {
  addObject,
  box,
  keyboardToggle,
  manyPoints,
  mathKeyboard,
  settingsOf,
} from "@/utils/addObject";

/** Right of a description, where an object has no control. */
const BLANK_PART = { x: 250, y: 12 };

test.describe("The add button on the selected object", () => {
  const addAfter = (page: Page, description: string) =>
    page.getByRole("button", {
      name: new RegExp(`^Add object after object \\d+, ${description}$`),
    });

  test("shows only while it has focus or its menu is open", async ({
    page,
    prepareScene,
  }) => {
    await page.goto(`/${await prepareScene(manyPoints(2).json())}`);
    const add = addAfter(page, "A0");
    // Whether it is what a pointer over it would touch.
    const isDrawn = () =>
      add.evaluate((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return (
          document.elementFromPoint(x + width / 2, y + height / 2) === button
        );
      });
    // Not on a field: after a press there, any focus is :focus-visible.
    await (await settingsOf(page, "A0")).root.click({ position: BLANK_PART });
    expect(await isDrawn()).toBe(false);

    await add.focus();
    expect(await isDrawn()).toBe(true);

    await add.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(add).toHaveCSS("clip-path", "none");
  });

  // React passes presses on the menu, and around it, to the object it belongs to.
  ["the scene", "the menu"].forEach((place) => {
    test(`doesn't let a drag on ${place} move the object`, async ({
      page,
      prepareScene,
    }) => {
      await page.goto(`/${await prepareScene(manyPoints(4).json())}`);
      await (await settingsOf(page, "A0")).field("Description").click();
      await addAfter(page, "A0").press("Enter");
      const heading = page.getByText("Points and curves");
      const start = await box(heading);
      const x = place === "the menu" ? start.x + 20 : 1000;

      await page.mouse.move(x, start.y + 5);
      await page.mouse.down();
      // Longer than a drag's delay.
      await page.waitForTimeout(300);
      await page.mouse.move(x, start.y + 200, { steps: 10 });
      await page.mouse.up();

      await expect(
        page.getByRole("tabpanel", { name: "Main" }).getByLabel("Description"),
      ).toHaveText(["Folder", "A0", "A1", "A2", "A3"]);
    });
  });

  [
    { name: "in a short window", width: 1280, height: 600 },
    { name: "on a phone", width: 390, height: 844 },
  ].forEach(({ name, width, height }) => {
    test(`opens a menu that fits the window, ${name}`, async ({
      page,
      prepareScene,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto(`/${await prepareScene(manyPoints(6).json())}`);
      await (
        await settingsOf(page, "A4")
      ).root
        .getByLabel("Description")
        .click();
      await addAfter(page, "A4").press("Enter");

      const menu = page.getByRole("menu");
      // Once it has opened, so that its box is its final size.
      await expect(menu).toHaveCSS("opacity", "1");
      await expect(menu.getByRole("menuitem").first()).toBeInViewport();
      await expect(menu.getByRole("menuitem").last()).toBeInViewport({
        ratio: 1,
      });
      const { x, y, width: menuWidth, bottom } = await box(menu);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + menuWidth).toBeLessThanOrEqual(width);
      expect(bottom).toBeLessThanOrEqual(height);
    });
  });
});

test("While Add Object is open, the list shows where the new object goes", async ({
  page,
  prepareScene,
}) => {
  await page.goto(`/${await prepareScene(manyPoints(12).json())}`);
  const { root } = await settingsOf(page, "A0");
  await root.getByLabel("Description").click();
  const marker = page.getByText("New object", { exact: true });
  await expect(marker).toBeHidden();
  await page.getByRole("tabpanel", { name: "Main" }).hover();
  await page.mouse.wheel(0, 5000);
  await expect(root).not.toBeInViewport();

  await page.getByRole("button", { name: "Add Object", exact: true }).click();

  await expect(marker).toBeInViewport({ ratio: 1 });
  const { y, height } = await box(marker);
  const { bottom } = await box(root);
  expect(Math.abs(y + height / 2 - bottom)).toBeLessThan(3);
  // Not under the menu.
  await expect(page.getByRole("menu")).toHaveCSS("opacity", "1");
  const markerBox = await box(marker);
  const menuBox = await box(page.getByRole("menu"));
  expect(markerBox.x + markerBox.width).toBeLessThanOrEqual(menuBox.x);

  await page.keyboard.press("Escape");
  await expect(marker).toBeHidden();
});

test("A slow click on an add button that its menu opens over adds nothing", async ({
  page,
  prepareScene,
}) => {
  await page.setViewportSize({ width: 500, height: 700 });
  await page.goto(`/${await prepareScene(manyPoints(1).json())}`);
  const button = page.getByRole("button", {
    name: "Add object at end of list",
  });
  const menu = page.getByRole("menu");

  // Longer than Base UI waits before a release on an item can choose it.
  await button.click({ delay: 500 });

  const { x, y, width, height } = await box(button);
  // On an item, since a release on a heading never chooses one.
  const isOverItem = await menu.evaluate(
    (el, [cx, cy]) => {
      const item = document
        .elementFromPoint(cx, cy)
        ?.closest('[role="menuitem"]');
      return el.contains(item ?? null);
    },
    [x + width / 2, y + height / 2],
  );
  expect(isOverItem).toBe(true);
  await expect(menu).toBeVisible();
  await expect(page.getByRole("form")).toHaveCount(2);
});

// 1280px at 400% zoom.
test("The add menu's equations fit in a 320px window", async ({
  page,
  prepareScene,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`/${await prepareScene(manyPoints(1).json())}`);
  await page.getByRole("button", { name: "Add Object", exact: true }).click();

  const widest = page
    .getByRole("menuitem", { name: "Implicit Surface" })
    .locator('[class*="equation"]');
  await expect(widest).toBeInViewport({ ratio: 1 });
});

test("A new object taller than the space left is scrolled fully into view", async ({
  page,
  prepareScene,
}) => {
  await page.goto(`/${await prepareScene(manyPoints(12).json())}`);

  await addObject(page, "Implicit Surface");

  const { root } = await settingsOf(page, "Implicit Surface");
  await expect(root).toBeInViewport({ ratio: 1 });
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

test("Closing the math keyboard leaves the list where it was scrolled to", async ({
  page,
  prepareScene,
}) => {
  await page.goto(`/${await prepareScene(manyPoints(12).json())}`);
  const first = (await settingsOf(page, "A0")).root;
  await addObject(page, "Point");
  await keyboardToggle(page).click();
  await expect(mathKeyboard(page)).toBeInViewport();

  await page.getByRole("tabpanel", { name: "Main" }).hover();
  await page.mouse.wheel(0, -5000);
  await expect(first).toBeInViewport();
  await keyboardToggle(page).click();

  await expect(mathKeyboard(page)).not.toBeInViewport();
  await expect(first).toBeInViewport();
});

test("Holding a color dot at the end of the list opens it as the math keyboard closes", async ({
  page,
  prepareScene,
}) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto(`/${await prepareScene(manyPoints(12).json())}`);
  await keyboardToggle(page).click();
  await (await settingsOf(page, "A11")).field("Coordinates").click();
  await expect(mathKeyboard(page)).toBeInViewport();
  await page.getByRole("tabpanel", { name: "Main" }).hover();
  await page.mouse.wheel(0, 5000);

  // The press takes focus from the field, which closes the keyboard.
  await (
    await settingsOf(page, "A10")
  ).root
    .getByRole("button", { name: "Show Graphic" })
    .click({ delay: 700 });

  await expect(mathKeyboard(page)).not.toBeInViewport();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("The list stays put when two scroll events come before a render", async ({
  page,
  prepareScene,
}) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto(`/${await prepareScene(manyPoints(12).json())}`);
  await keyboardToggle(page).click();
  const { root } = await settingsOf(page, "A11");
  await root.getByLabel("Description").click();
  await root.hover({ position: BLANK_PART });
  await page.mouse.wheel(0, 5000);
  await page.waitForTimeout(500);
  await keyboardToggle(page).click();
  await expect(mathKeyboard(page)).not.toBeInViewport();
  const { y } = await box(root);

  await page
    .getByRole("tabpanel", { name: "Main" })
    .locator('[class*="scrollable"]')
    .evaluate(async (list) => {
      list.scrollBy(0, -100);
      list.dispatchEvent(new Event("scroll"));
      list.dispatchEvent(new Event("scroll"));
      await new Promise((resolve) => {
        setTimeout(resolve, 200);
      });
    });

  expect((await box(root)).y).toBeCloseTo(y + 100, 0);
});

test.describe("On a phone held sideways", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true });

  test("the list can't be scrolled out of view once the math keyboard closes", async ({
    page,
    prepareScene,
  }) => {
    await page.goto(`/${await prepareScene(manyPoints(4).json())}`);
    await addObject(page, "Point");
    await expect(mathKeyboard(page)).toBeInViewport();
    // On the scene.
    await page.touchscreen.tap(700, 100);
    await expect(mathKeyboard(page)).not.toBeInViewport();

    const { root } = await settingsOf(page, "Point");
    await root.hover({ position: BLANK_PART });
    await page.mouse.wheel(0, 5000);
    // Being in view passes at once if the scroll hasn't happened yet.
    await page.waitForTimeout(500);

    await expect(root).toBeInViewport({ ratio: 1 });
  });
});

test.describe("On a phone", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true });

  test("scrolling past the end of the list doesn't scroll the page", async ({
    page,
    prepareScene,
  }) => {
    await page.goto(`/${await prepareScene(manyPoints(12).json())}`);
    await addObject(page, "Point");
    await expect(mathKeyboard(page)).toBeInViewport();
    await page.getByRole("tabpanel", { name: "Main" }).hover();
    // A wheel scrolls the page only from a gesture that begins at the end.
    await page.mouse.wheel(0, 5000);
    await page.waitForTimeout(500);
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("the math keyboard's button doesn't cover the add menu", async ({
    page,
    prepareScene,
  }) => {
    await page.goto(`/${await prepareScene(manyPoints(12).json())}`);
    await addObject(page, "Point");
    await expect(mathKeyboard(page)).toBeInViewport();
    await page.getByRole("button", { name: "Add Object", exact: true }).click();
    const last = page.getByRole("menuitem", { name: "Folder" });
    await last.scrollIntoViewIfNeeded();

    // Fails if anything else would take the click.
    await last.click({ position: { x: 20, y: 10 } });

    await expect(
      page.getByRole("form", { name: "Folder", exact: true }),
    ).toHaveCount(2);
  });
});
