import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import { test } from "@/fixtures/users";
import { descriptionsOf, focusCoords } from "@/utils/mathfield";
import AppPage from "@/utils/pages/AppPage";
import { getByFieldLabel } from "@/utils/selectors";

/**
 * Collects the text that polite live regions take from now on: what a screen
 * reader announces.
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
  error = "",
  isInvalid = !!error,
) => {
  const focused = focusedIn(page);
  const invalid = String(isInvalid);
  await expect(focused).toHaveAccessibleName(name);
  await expect(focused).toHaveAttribute("aria-invalid", invalid);
  await expect
    .poll(() => descriptionsOf(focused))
    .toEqual(error ? [expect.stringContaining(error)] : []);
  // By its source, NVDA reads the group around the focused element first, with
  // its description: an error on both is read twice.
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
        invalid,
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

  // `[1,2,3]+` and `[1,2,3]+q` are both errors.
  await page.keyboard.press("+");
  await page.clock.runFor(900);
  await page.keyboard.press("q");
  await page.clock.runFor(900);
  // `[1,2,3]+2q` has the same error as `[1,2,3]+q`.
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("2");
  await page.clock.runFor(900);
  await expect(page.getByRole("tooltip")).toHaveText(/^Undefined symbol/);
  expect(await announcements(page)).toEqual([]);
  await expect(focusedIn(page)).toHaveAttribute("aria-invalid", "false");
  await page.clock.runFor(200);
  expect(await announcements(page)).toEqual(["Undefined symbol 'Q'"]);

  // Fixing it leaves nothing to announce.
  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.clock.runFor(2000);
  expect(await announcements(page)).toHaveLength(1);
  // The `page` fixture's teardown waits for a timer.
  await page.clock.resume();
});

test("A math field's error is announced even if focus leaves before typing pauses", async ({
  page,
  prepareScene,
}) => {
  await focusCoords(page, prepareScene, String.raw`\left[1,2,3\right]`);
  await page.keyboard.press("End");
  await recordAnnouncements(page);
  await page.keyboard.type("+q", { delay: 50 });
  await page.keyboard.press("Tab");
  await expect
    .poll(() => announcements(page))
    .toEqual(["Undefined symbol 'Q'"]);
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
  await expectRead(page, "Coordinates: 1 plus", "Unexpected end");
  await page.clock.runFor(2000);
  expect(await announcements(page)).toEqual([]);

  // Another error, and then the first again, are both news.
  await page.keyboard.press("End");
  await page.keyboard.press("q");
  await page.clock.runFor(1100);
  await page.keyboard.press("Backspace");
  await page.clock.runFor(1100);
  expect(await announcements(page)).toEqual([
    "Undefined symbol 'Q'",
    expect.stringContaining("Unexpected end"),
  ]);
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

test("A focused math field is read with its label and its math, however focus reaches it", async ({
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

  await item.field("Value (left-hand side)").focus();
  await expectRead(page, lhs);
});

// By its source, NVDA speaks the focused element's name and description each
// time they change.
test("A math field's name and description don't change while it has focus, but for a fixed error", async ({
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
  await expectRead(page, name, "", true);

  await getByFieldLabel(page, "Description").last().focus();
  await mf.focus();
  await expectRead(page, newName, "Undefined symbol");

  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expectRead(page, newName);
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
  await expectRead(page, "Value (right-hand side): plus 10");
});

// MathLive's own spoken form of `cases` is empty.
test("A piecewise definition is read by row and column", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder().variable({
    description: "V",
    value: {
      type: "assignment",
      lhs: "a",
      rhs: String.raw`\begin{cases}1&1<2\\ 0&\text{otherwise}\end{cases}`,
    },
  });
  await page.goto(`/${await prepareScene(scene.json())}`);
  const item = await new AppPage(page).getUniqueItemSettings({
    description: "V",
  });
  await item.field("Value (right-hand side)").focus();
  await expectRead(
    page,
    "Value (right-hand side): begin cases row 1 column 1: 1, column 2: 1 is less than 2, row 2 column 1: 0, column 2: otherwise end cases",
  );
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
  await expectRead(page, "Coordinates: 1 plus", "Unexpected end");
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
  await expectRead(page, "Coordinates: 1 plus", "Unexpected end");
});
