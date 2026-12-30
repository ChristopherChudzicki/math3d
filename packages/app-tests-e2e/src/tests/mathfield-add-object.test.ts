import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import { test } from "@/fixtures/users";
import AppPage from "@/utils/pages/AppPage";
import { getLatex } from "@/utils/selectors";

const addObject = async (page: Page, label: string, button = "Add Object") => {
  await page.getByRole("button", { name: button, exact: true }).click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
};

const settingsOf = (page: Page, description: string) =>
  new AppPage(page).getUniqueItemSettings({ description });

const toggleButton = (page: Page) => page.getByTestId("toggle-keyboard-button");

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (!found) throw new Error("Expected the element to be drawn");
  return { ...found, bottom: found.y + found.height };
};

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

["Add object after A0", "Add object at end of list"].forEach((button) => {
  test(`Typing right after "${button}" replaces the default`, async ({
    page,
    prepareScene,
  }) => {
    await page.goto(`/${await prepareScene(manyPoints(2).json())}`);
    await (await settingsOf(page, "A0")).field("Coordinates").click();

    await addObject(page, "Vector", button);
    await page.keyboard.type("[1,2,3]", { delay: 40 });

    const components = (await settingsOf(page, "Vector")).field("Components");
    await expect
      .poll(() => components.evaluate(getLatex))
      .toBe(String.raw`\left\lbrack1,2,3\right\rbrack`);
  });
});

test.describe("The add button on the selected object", () => {
  const addAfter = (page: Page, description: string) =>
    page.getByRole("button", { name: `Add object after ${description}` });

  test("stays put when the object widens", async ({ page, prepareScene }) => {
    const scene = new SceneBuilder();
    const coords = `\\left\\lbrack${"1+".repeat(20)}1,0,0\\right\\rbrack`;
    scene.folder().point({ description: "Wide", coords });
    await page.goto(`/${await prepareScene(scene.json())}`);
    const item = await settingsOf(page, "Wide");
    await item.field("Description").click();
    const { x } = await box(addAfter(page, "Wide"));
    const { width } = await box(item.root);

    await item.field("Coordinates").click();

    await expect
      .poll(async () => (await box(item.root)).width)
      .toBeGreaterThan(width + 50);
    expect((await box(addAfter(page, "Wide"))).x).toBeCloseTo(x);
  });

  test("isn't covered by the object's error", async ({
    page,
    prepareScene,
  }) => {
    await page.goto(`/${await prepareScene(manyPoints(3).json())}`);
    const coords = (await settingsOf(page, "A0")).field("Coordinates");
    await coords.click();
    await coords.press("+");
    await expect(page.getByRole("tooltip")).toBeVisible();

    // Fails if anything else would take the click.
    await addAfter(page, "A0").click();

    await expect(page.getByRole("menu")).toBeVisible();
  });

  // React passes presses on the menu, and around it, to the object it belongs to.
  ["the scene", "the menu"].forEach((place) => {
    test(`doesn't let a drag on ${place} move the object`, async ({
      page,
      prepareScene,
    }) => {
      await page.goto(`/${await prepareScene(manyPoints(4).json())}`);
      await (await settingsOf(page, "A0")).field("Description").click();
      await addAfter(page, "A0").click();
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

  test("ignores the second press of a double-click on the object", async ({
    page,
    prepareScene,
  }) => {
    await page.goto(`/${await prepareScene(manyPoints(2).json())}`);
    const { root } = await settingsOf(page, "A0");
    const { width, height } = await box(root);

    // The first press selects the object, which puts the button here.
    await root.dblclick({ position: { x: width / 2, y: height - 4 } });

    await expect(addAfter(page, "A0")).toBeVisible();
    await expect(page.getByRole("menu")).toBeHidden();
  });

  [
    { name: "halfway down the list", width: 1280, height: 800 },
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
      await addAfter(page, "A4").click();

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

  test("a new object and its add button are above the math keyboard's button", async ({
    page,
  }) => {
    // It hangs below its object.
    const add = page.getByRole("button", { name: "Add object after Point" });
    // The keyboard's button sits on top of the open keyboard.
    await expect(async () => {
      const button = await box(toggleButton(page));
      expect((await box(add)).bottom).toBeLessThanOrEqual(button.y);
    }).toPass({ timeout: 5000 });
  });

  test("the add menu stays put as the math keyboard closes", async ({
    page,
  }) => {
    // Tall enough that the menu doesn't fill the window.
    await page.setViewportSize({ width: 390, height: 844 });
    // High in the window with the list scrolled to its end, where the list
    // scrolls most as its room for the keyboard goes.
    await (await settingsOf(page, "A7")).field("Coordinates").click();
    const add = page.getByRole("button", { name: "Add object after A7" });
    const before = await box(add);
    // In each frame, since the keyboard closes soon after the menu opens.
    const positions = await page.evaluateHandle(() => {
      const found = new Set<number>();
      const record = () => {
        const menu = document.querySelector("[role=menu]");
        // Its parent, because the menu itself grows as it opens.
        const top = menu?.parentElement?.getBoundingClientRect().top;
        if (top !== undefined) found.add(Math.round(top));
        requestAnimationFrame(record);
      };
      record();
      return found;
    });

    await add.click();

    await expect(page.locator(".ML__keyboard .MLK__plate")).toBeHidden();
    await expect
      .poll(async () => (await box(add)).y)
      .toBeGreaterThan(before.y + 50);
    expect(await positions.evaluate((found) => [...found])).toHaveLength(1);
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
