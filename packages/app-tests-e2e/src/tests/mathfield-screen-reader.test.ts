import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { MathfieldElement } from "mathlive";
import { SceneBuilder } from "@math3d/mock-api";
import { test } from "@/fixtures/users";
import {
  descriptionsOf,
  focusCoords,
  focusEmptyCoords,
} from "@/utils/mathfield";
import AppPage from "@/utils/pages/AppPage";
import { getByFieldLabel } from "@/utils/selectors";

/**
 * Collects the text that the app's polite live regions take from now on: what
 * a screen reader announces for them. MathLive's own region, inside each
 * field's shadow root, is out of its sight.
 */
const recordAnnouncements = (page: Page) =>
  page.evaluate(() => {
    const announced: string[] = [];
    Object.assign(window, { announced });
    new MutationObserver((records) => {
      const regions = records.map(
        ({ target }) =>
          (target instanceof Element ? target : target.parentElement)?.closest(
            "[aria-live=polite]",
          ),
      );
      new Set(regions).forEach((region) => {
        if (!region) return;
        const text = region.textContent?.trim();
        if (text) announced.push(text);
      });
    }).observe(document, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });

const announcements = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { announced: string[] }).announced);

/**
 * The element inside a math field that has focus, whatever MathLive makes it:
 * the app finds MathLive's textbox by its part name, and an update that moves
 * focus elsewhere must fail these tests.
 */
const focusedIn = (page: Page) => page.locator("math-field :focus");

/** The focused node of Chromium's accessibility tree. */
const chromiumFocus = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  const { result } = await cdp.send("Runtime.evaluate", {
    expression: `(() => {
      let el = document.activeElement;
      while (el.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
      return el;
    })()`,
  });
  const { nodes } = await cdp.send("Accessibility.getPartialAXTree", {
    objectId: result.objectId,
    fetchRelatives: false,
  });
  await cdp.detach();
  const [{ role, name, description, properties }] = nodes;
  return {
    role: role?.value,
    name: name?.value,
    description: description?.value ?? "",
    invalid: properties?.find((prop) => prop.name === "invalid")?.value.value,
  };
};

/**
 * Expects a screen reader to read this for the math field that has focus:
 * `name`, its `error` if it has one, and whether it is invalid.
 */
const expectRead = async (
  page: Page,
  name: string,
  options: { error?: string; invalid?: boolean } = {},
) => {
  const { error = "", invalid = !!error } = options;
  const focused = focusedIn(page);
  await expect(focused).toHaveAccessibleName(name);
  await expect(focused).toHaveAttribute("aria-invalid", String(invalid));
  await expect
    .poll(() => descriptionsOf(focused))
    .toEqual(error ? [expect.stringContaining(error)] : []);
  // On the group around the focused element too, an error would be read twice
  // (see `useTextboxAria`).
  const group = page.locator("math-field", { has: page.locator(":focus") });
  await expect(group).toHaveCount(1);
  await expect(group).not.toHaveAttribute("aria-describedby");
  await expect(group).not.toHaveAttribute("aria-invalid");
  if (page.context().browser()?.browserType().name() === "chromium") {
    await expect
      .poll(() => chromiumFocus(page))
      .toEqual({
        role: "textbox",
        name,
        description: error ? expect.stringContaining(error) : "",
        invalid: String(invalid),
      });
  }
};

test("A math field's error is announced when typing pauses, and not after each key", async ({
  page,
  prepareScene,
}) => {
  await page.clock.install();
  await focusCoords(page, prepareScene, String.raw`\left[1,2,3\right]`);
  await page.keyboard.press("End");
  await recordAnnouncements(page);
  await page.clock.pauseAt(Date.now() + 60_000);

  try {
    // `[1,2,3]+` and `[1,2,3]+q` are both errors.
    await page.keyboard.press("+");
    await page.clock.runFor(900);
    await page.keyboard.press("q");
    await page.clock.runFor(900);
    await expect(page.getByRole("tooltip")).toHaveText(/^Undefined symbol/);
    expect(await announcements(page)).toEqual([]);
    await expect(focusedIn(page)).toHaveAttribute("aria-invalid", "false");
    await page.clock.runFor(1000);
    await expect
      .poll(() => announcements(page))
      .toEqual(["Undefined symbol 'Q'"]);
    await expect(focusedIn(page)).toHaveAttribute("aria-invalid", "true");
  } finally {
    // The `page` fixture's teardown waits for a timer.
    await page.clock.resume();
  }
});

test("An error already in a math field is read, not announced, when focus returns", async ({
  page,
  prepareScene,
}) => {
  await page.clock.install();
  const mf = await focusCoords(page, prepareScene, "1+");
  await recordAnnouncements(page);
  await getByFieldLabel(page, "Description").last().focus();
  await mf.focus();
  await expectRead(page, "Coordinates: 1 plus", { error: "Unexpected end" });
  await page.clock.runFor(2000);
  expect(await announcements(page)).toEqual([]);
});

// A screen reader's cursor scrolls to what it reads.
test("Scrolling to a field's announcement doesn't scroll the app out of view", async ({
  page,
  prepareScene,
}) => {
  await page.setViewportSize({ width: 1280, height: 450 });
  const scene = new SceneBuilder();
  const folder = scene.folder();
  for (let i = 0; i < 8; i += 1) folder.point({ description: `P${i}` });
  await page.goto(`/${await prepareScene(scene.json())}`);
  const item = await new AppPage(page).getUniqueItemSettings({
    description: "P7",
  });
  await item.root
    .locator("[aria-live=polite]")
    .last()
    .evaluate((el) => el.scrollIntoView());
  await expect(page.getByRole("tab", { name: "Main" })).toBeInViewport({
    ratio: 1,
  });
});

test("A math field that Tab brings focus to is read with its label and its math", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder().variable({
    description: "V",
    value: { type: "assignment", lhs: "a", rhs: String.raw`3^{2}+\frac{7}{x}` },
  });
  scene.folder().variable({
    description: "X",
    value: { type: "assignment", lhs: "x", rhs: "2" },
  });
  await page.goto(`/${await prepareScene(scene.json())}`);
  const item = await new AppPage(page).getUniqueItemSettings({
    description: "V",
  });
  const lhs = "Value (left-hand side): 'A'";
  const rhs = "Value (right-hand side): 3 squared plus 7 over 'X'";

  await item.field("Description").focus();
  await page.keyboard.press("Tab");
  await expectRead(page, lhs);

  await page.keyboard.press("Tab");
  await expectRead(page, rhs);
});

// The stale name is a limit, not a goal: `useTextboxAria` says what it avoids.
test("A focused math field keeps its name, and loses its description when its error is fixed", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusCoords(
    page,
    prepareScene,
    String.raw`\left[1,2,3\right]`,
  );
  const name = "Coordinates: [1 comma 2 comma 3]";
  const newName = `${name} plus 'Q'`;
  await page.keyboard.press("End");
  await recordAnnouncements(page);
  await page.keyboard.type("+q", { delay: 50 });
  await expect.poll(() => announcements(page)).toHaveLength(1);
  await expectRead(page, name, { invalid: true });

  await getByFieldLabel(page, "Description").last().focus();
  await mf.focus();
  await expectRead(page, newName, { error: "Undefined symbol" });

  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expectRead(page, newName);
});

// Focus goes to MathLive's menu and back without leaving the field.
test("A math field's name is up to date when focus returns from its menu", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  // Makes a piecewise definition with the caret in it, which the menu needs.
  await mf.pressSequentially("cases");
  await page.keyboard.press("7");
  // A right-click elsewhere in the field could move the caret out of it.
  const seven = await mf.evaluate((el: MathfieldElement) => {
    const box = el.getElementInfo(el.position)?.bounds;
    if (!box) throw new Error("No symbol at the caret");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  await page.mouse.click(seven.x, seven.y, { button: "right" });
  await expect(page.getByRole("menuitem").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(focusedIn(page)).toHaveAccessibleName(/column 1: 7/);
});

test("A math field announces a caret move and a deletion in words alone", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  // MathLive's own live region, which it fills as the caret moves.
  const announced = mf.locator("[role=status]");
  await mf.pressSequentially("x+1");
  await page.keyboard.press("ArrowLeft");
  await expect(announced).toHaveText(/^\s*plus\s*$/);
  await page.keyboard.press("Backspace");
  await expect(announced).toHaveText(/^deleted:\s*plus\s*$/);
});

test("A math field whose value was changed elsewhere is read with the new one", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder().variableSlider(
    {
      value: { type: "assignment", lhs: "a", rhs: "1" },
      range: { type: "array", items: ["0", "10"] },
    },
    "the_slider",
  );
  await page.goto(`/${await prepareScene(scene.json())}`);
  const item = await new AppPage(page).getUniqueItemSettings({
    id: "the_slider",
  });
  const rhs = item.field("Value (right-hand side)");
  await rhs.focus();
  await expectRead(page, "Value (right-hand side): 1");

  await item.root.getByRole("slider").press("End");
  await rhs.focus();
  // The slider writes a positive value with its sign: `+10`.
  await expectRead(page, "Value (right-hand side): plus 10");
});

test("A math field labeled by another element is read with that label", async ({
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
  await getByFieldLabel(settings.root, "Z-Bias", { exact: true }).focus();
  await expectRead(page, "Z-Bias: 0");
});

// Moving a math field in the DOM makes MathLive replace what is inside it.
test("A math field is still read after its item is moved", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  const folder = scene.folder();
  folder.point({ description: "P1", coords: "1+" });
  folder.point({ description: "P2" });
  await page.goto(`/${await prepareScene(scene.json())}`);
  const item = await new AppPage(page).getUniqueItemSettings({
    description: "P1",
  });
  const coords = item.field("Coordinates");
  await coords.focus();
  await expectRead(page, "Coordinates: 1 plus", { error: "Unexpected end" });
  const textbox = await focusedIn(page).elementHandle();

  await page
    .locator("[aria-roledescription=sortable]", { has: item.root })
    .last()
    .focus();
  await page.keyboard.press("Space");
  await expect(page.getByText(/moved over .* 1\.$/)).toBeAttached();
  // A key can come before dnd-kit has measured the items, and do nothing.
  await expect(async () => {
    await page.keyboard.press("ArrowDown");
    await expect(page.getByText(/moved over .* 2\.$/)).toBeAttached({
      timeout: 500,
    });
  }).toPass();
  await page.keyboard.press("Space");
  await expect
    .poll(() => textbox?.evaluate((el) => el.isConnected))
    .toBe(false);
  // The copy of the item that was dragged is gone.
  await expect(coords).toHaveCount(1);

  await coords.focus();
  await expectRead(page, "Coordinates: 1 plus", { error: "Unexpected end" });
});
