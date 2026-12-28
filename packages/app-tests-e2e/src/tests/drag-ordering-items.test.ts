import { Locator, Page, expect } from "@playwright/test";
import { test } from "@/fixtures/users";
import { SceneBuilder } from "@math3d/mock-api";
import AppPage from "@/utils/pages/AppPage";
import { getLatex } from "@/utils/selectors";

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const drag = async (
  page: Page,
  source: Locator,
  target: Locator,
  {
    sourceOffset = { x: 100, y: 5 },
    targetOffset = { x: 25, y: 25 },
    steps = 10, // Reduced from 25 to avoid timeout under load
    downTimeout = 150,
    finish = () => page.mouse.up(),
  } = {},
) => {
  const h1 = await source.elementHandle();
  const h2 = await target.elementHandle();
  const bbox1 = await h1?.boundingBox();
  const bbox2 = await h2?.boundingBox();
  if (!bbox1 || !bbox2) {
    throw new Error("Should not be null");
  }
  const sourcePos = {
    x: bbox1.x + sourceOffset.x,
    y: bbox1.y + sourceOffset.y,
  };
  const targetPos = {
    x: bbox2.x + targetOffset.x,
    y: bbox2.y + targetOffset.y,
  };
  await page.mouse.move(sourcePos.x, sourcePos.y);
  await page.mouse.down();
  await sleep(downTimeout);
  await page.mouse.move(targetPos.x, targetPos.y, { steps });
  await page.mouse.move(targetPos.x, targetPos.y, { steps });
  await finish();
};

const getItem = (
  page: Page,
  folderDescription: string,
  itemDescription?: string,
) => {
  const folder = page.locator("css=[aria-roledescription='sortable']", {
    hasText: folderDescription,
  });
  if (!itemDescription) return folder;
  return folder.locator("css=[aria-roledescription='sortable']", {
    hasText: itemDescription,
  });
};

const getAllItemDescriptions = async (page: Page, count = 9) => {
  const locator = page.locator(
    "css=[aria-roledescription='sortable'] [aria-label='Description']",
  );
  await expect(locator).toHaveCount(count);
  return locator.evaluateAll((list) => list.map((el) => el.innerHTML));
};

const initialOrder = [
  "F1",
  "P1a",
  "P1b",
  "F2",
  "P2a",
  "P2b",
  "F3",
  "P3a",
  "P3b",
];

const makeFolderScene = (f1Properties = {}) => {
  const scene = new SceneBuilder();
  const f1 = scene.folder({ description: "F1", ...f1Properties });
  f1.point({ description: "P1a" });
  f1.point({ description: "P1b" });
  const f2 = scene.folder({ description: "F2" });
  f2.point({ description: "P2a" });
  f2.point({ description: "P2b" });
  const f3 = scene.folder({ description: "F3" });
  f3.point({ description: "P3a" });
  f3.point({ description: "P3b" });
  return scene.json();
};

let key: string;
test.beforeAll(async ({ prepareScene }) => {
  key = await prepareScene(makeFolderScene());
});

test("Dragging item X after item Y", async ({ page }) => {
  await page.goto(`/${key}`);
  // Wait for sortable items to be ready
  await page.locator("css=[aria-roledescription='sortable']").first().waitFor();
  const source = getItem(page, "F2", "P2a");
  const target = getItem(page, "F3", "P3b");

  await expect(await getAllItemDescriptions(page)).toEqual(initialOrder);
  // Ensure elements are visible and stable before dragging
  await expect(source).toBeVisible();
  await expect(target).toBeVisible();
  await drag(page, source, target);
  const after = await getAllItemDescriptions(page);
  expect(after).toEqual("F1 P1a P1b F2 P2b F3 P3a P3b P2a".split(" "));
});

test("Dragging item X before item Y", async ({ page }) => {
  await page.goto(`/${key}`);
  // Wait for sortable items to be ready
  await page.locator("css=[aria-roledescription='sortable']").first().waitFor();
  const source = getItem(page, "F3", "P3b");
  const target = getItem(page, "F2", "P2b");

  await expect(await getAllItemDescriptions(page)).toEqual(initialOrder);
  // Ensure elements are visible and stable before dragging
  await expect(source).toBeVisible();
  await expect(target).toBeVisible();
  await drag(page, source, target);
  const after = await getAllItemDescriptions(page);
  expect(after).toEqual("F1 P1a P1b F2 P2a P3b P2b F3 P3a".split(" "));
});

test("Dragging folder X after folder Y", async ({ page }) => {
  await page.goto(`/${key}`);
  // Wait for sortable items to be ready
  await page.locator("css=[aria-roledescription='sortable']").first().waitFor();
  const source = getItem(page, "F2");
  const target = getItem(page, "F3");

  await expect(await getAllItemDescriptions(page)).toEqual(initialOrder);
  // Ensure elements are visible and stable before dragging
  await expect(source).toBeVisible();
  await expect(target).toBeVisible();
  await drag(page, source, target);
  const after = await getAllItemDescriptions(page);
  expect(after).toEqual("F1 P1a P1b F3 P3a P3b F2 P2a P2b".split(" "));
});

test("Dragging folder X before folder Y", async ({ page }) => {
  await page.goto(`/${key}`);
  // Wait for sortable items to be ready
  await page.locator("css=[aria-roledescription='sortable']").first().waitFor();
  const source = getItem(page, "F3");
  const target = getItem(page, "F2");

  await expect(await getAllItemDescriptions(page)).toEqual(initialOrder);
  // Ensure elements are visible and stable before dragging
  await expect(source).toBeVisible();
  await expect(target).toBeVisible();
  await drag(page, source, target, { targetOffset: { x: 5, y: 10 } });
  const after = await getAllItemDescriptions(page);
  expect(after).toEqual("F1 P1a P1b F3 P3a P3b F2 P2a P2b".split(" "));
});

test("Items can be reordered below a collapsed folder", async ({
  page,
  prepareScene,
}) => {
  const collapsedKey = await prepareScene(
    makeFolderScene({ isCollapsed: "true" }),
  );
  await page.goto(`/${collapsedKey}`);
  const source = getItem(page, "F2", "P2a");
  await source.waitFor();
  await drag(page, source, getItem(page, "F2", "P2b"), {
    targetOffset: { x: 100, y: 25 },
  });
  expect(await getAllItemDescriptions(page)).toEqual(
    "F1 P1a P1b F2 P2b P2a F3 P3a P3b".split(" "),
  );
});

[
  { name: "collapsed folder", contents: ["P1"] },
  { name: "collapsed empty folder", contents: [] },
].forEach(({ name, contents }) => {
  test(`An item can't be dropped in a ${name}`, async ({
    page,
    prepareScene,
  }) => {
    const scene = new SceneBuilder();
    const f1 = scene.folder({ description: "F1", isCollapsed: "true" });
    contents.forEach((description) => f1.point({ description }));
    const f2 = scene.folder({ description: "F2" });
    f2.point({ description: "P2a" });
    f2.point({ description: "P2b" });
    await page.goto(`/${await prepareScene(scene.json())}`);
    const source = getItem(page, "F2", "P2b");
    await source.waitFor();
    await drag(page, source, getItem(page, "F1"), {
      targetOffset: { x: 100, y: 5 },
    });
    // It stays at the last place it could be dropped.
    expect(await getAllItemDescriptions(page, contents.length + 4)).toEqual([
      "F1",
      ...contents,
      ..."F2 P2b P2a".split(" "),
    ]);
  });
});

test("An item dragged onto another folder's first item drops below it", async ({
  page,
}) => {
  await page.goto(`/${key}`);
  const source = getItem(page, "F1", "P1b");
  await source.waitFor();
  await drag(page, source, getItem(page, "F2", "P2a"));
  expect(await getAllItemDescriptions(page)).toEqual(
    "F1 P1a F2 P2a P1b P2b F3 P3a P3b".split(" "),
  );
});

test("An item dragged past the end of the list drops at the end", async ({
  page,
}) => {
  await page.goto(`/${key}`);
  const source = getItem(page, "F3", "P3a");
  await source.waitFor();
  await drag(page, source, getItem(page, "F3", "P3b"), {
    targetOffset: { x: 100, y: 200 },
  });
  expect(await getAllItemDescriptions(page)).toEqual(
    "F1 P1a P1b F2 P2a P2b F3 P3b P3a".split(" "),
  );
});

test("An item much taller than an empty folder can be dropped in it", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder({ description: "F1" }).explicitSurface({ description: "Tall" });
  scene.folder({ description: "F2" });
  await page.goto(`/${await prepareScene(scene.json())}`);
  const source = getItem(page, "F1", "Tall");
  await source.waitFor();
  await drag(page, source, getItem(page, "F2"), {
    targetOffset: { x: 100, y: 60 },
  });
  expect(await getAllItemDescriptions(page, 3)).toEqual(
    "F1 F2 Tall".split(" "),
  );
});

test("An item shorter than an empty folder can be dropped in it", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder({ description: "F1" }).point({ description: "P1" });
  scene.folder({ description: "F2" });
  await page.goto(`/${await prepareScene(scene.json())}`);
  // Make the item shorter than the "Empty folder" box. Moving it to F2 then
  // brings F1's new box closer to it than its own place, and back again.
  await page.addStyleTag({
    content: `[aria-roledescription='sortable'] [aria-roledescription='sortable'] {
      height: 40px;
      overflow: hidden;
    }`,
  });
  await drag(page, getItem(page, "F1", "P1"), getItem(page, "F2"), {
    targetOffset: { x: 100, y: 60 },
  });
  expect(await getAllItemDescriptions(page, 3)).toEqual("F1 F2 P1".split(" "));
});

test("Escape puts a dragged item back", async ({ page }) => {
  await page.goto(`/${key}`);
  const source = getItem(page, "F1", "P1a");
  await source.waitFor();
  await drag(page, source, getItem(page, "F2", "P2b"), {
    finish: async () => {
      await expect(getItem(page, "F2", "P1a")).toBeVisible();
      await page.keyboard.press("Escape");
      await page.mouse.up();
    },
  });
  expect(await getAllItemDescriptions(page)).toEqual(initialOrder);

  await source.hover();
  await source.getByRole("button", { name: "Remove Item" }).click();
  expect(await getAllItemDescriptions(page, 8)).toEqual(
    "F1 P1b F2 P2a P2b F3 P3a P3b".split(" "),
  );
});

[
  {
    name: "past an open empty folder",
    source: "F1",
    target: "F2",
    expected: "F2 F1 P1 F3",
  },
  {
    name: "that is open and empty",
    source: "F2",
    target: "F3",
    expected: "F1 P1 F3 F2",
  },
].forEach(({ name, source, target, expected }) => {
  test(`Dragging a folder ${name}`, async ({ page, prepareScene }) => {
    const scene = new SceneBuilder();
    scene.folder({ description: "F1" }).point({ description: "P1" });
    scene.folder({ description: "F2" });
    scene.folder({ description: "F3" });
    await page.goto(`/${await prepareScene(scene.json())}`);
    await getItem(page, source).waitFor();
    await drag(page, getItem(page, source), getItem(page, target), {
      targetOffset: { x: 100, y: 60 },
    });
    expect(await getAllItemDescriptions(page, 4)).toEqual(expected.split(" "));
  });
});

[
  {
    name: "above the first in its folder",
    item: ["F2", "P2b"],
    arrow: "ArrowUp",
    expected: "F1 P1a P1b F2 P2b P2a F3 P3a P3b",
  },
  {
    name: "to the next folder",
    item: ["F1", "P1b"],
    arrow: "ArrowDown",
    expected: "F1 P1a F2 P2a P1b P2b F3 P3a P3b",
  },
].forEach(({ name, item: [folder, description], arrow, expected }) => {
  test(`An item can be moved ${name} with the keyboard`, async ({ page }) => {
    await page.goto(`/${key}`);
    const press = async (keyName: string) => {
      await page.keyboard.press(keyName);
      await sleep(300);
    };
    await getItem(page, folder, description).focus();
    await press("Space");
    await press(arrow);
    await press("Space");
    expect(await getAllItemDescriptions(page)).toEqual(expected.split(" "));
  });
});

test("A reordered item's fields keep the app's shortcuts and keybindings", async ({
  page,
}) => {
  await page.goto(`/${key}`);
  await page.locator("css=[aria-roledescription='sortable']").first().waitFor();
  const source = getItem(page, "F2", "P2a");
  const target = getItem(page, "F2", "P2b");
  await expect(source).toBeVisible();
  await expect(target).toBeVisible();
  await drag(page, source, target);
  expect(await getAllItemDescriptions(page)).toEqual(
    "F1 P1a P1b F2 P2b P2a F3 P3a P3b".split(" "),
  );

  const app = new AppPage(page);
  const expectOptionsApply = async (description: string) => {
    const item = await app.getUniqueItemSettings({ description });
    const mf = item.field("Coordinates");
    await mf.click();
    await mf.pressSequentially("rescale");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toContain(String.raw`\operatorname{\mathrm{rescale}}`);
    await page.keyboard.press("Escape");
    await mf.pressSequentially("x");
    await expect(mf).toHaveJSProperty("mode", "math");
    // MathLive's own binding for alt+\ inserts "\backslash".
    await page.keyboard.press("Alt+Backslash");
    await mf.pressSequentially("y");
    await expect.poll(() => mf.evaluate(getLatex)).toMatch(/xy$/);
  };
  // The reorder moves one of the two items in the DOM; which is React's choice.
  await expectOptionsApply("P2a");
  await expectOptionsApply("P2b");
});
