import { test } from "@/fixtures/users";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import { expectDescriptions } from "@/utils/mathfield";
import AppPage from "@/utils/pages/AppPage";
import { getByFieldLabel } from "@/utils/selectors";

test("Settings details toggle", async ({ page, prepareScene }) => {
  const scene = new SceneBuilder();
  scene //
    .folder({ description: "Folder 1" })
    .point(
      { color: "orange", coords: String.raw`\left[1,2,3\right]` },
      "F1_point",
    );

  const key = await prepareScene(scene);
  await page.goto(`/${key}`);
  const app = new AppPage(page);

  // Locate item
  const item = await app.getUniqueItemSettings({ id: "F1_point" });
  await expect(item.root).toBeVisible();

  // Locate More Settings
  const moreSettings = item.moreSettings();
  await moreSettings.opener().click();
  await expect(moreSettings.root).toBeVisible();

  // Locate zBias
  const zBias = getByFieldLabel(moreSettings.root, "Z-Bias", { exact: true });
  await expect(zBias).toBeVisible();
  const descriptionToggle = moreSettings.root.getByRole("button", {
    name: "Show Z-Bias Description",
  });

  await expect(descriptionToggle).toBeVisible();
  await expect(descriptionToggle).toHaveAttribute("aria-pressed", "false");
  await expectDescriptions(zBias, []);
  await descriptionToggle.click();

  await expect(descriptionToggle).toHaveAttribute("aria-pressed", "true");
  await expectDescriptions(zBias, [/Offset the object/]);
});

test("A settings popover hides when the sidebar scrolls its button out of view", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  const folder = scene.folder();
  folder.point({}, "the_point");
  // Enough items that the sidebar scrolls.
  for (let i = 0; i < 12; i += 1) folder.point();
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);
  const app = new AppPage(page);
  const item = await app.getUniqueItemSettings({ id: "the_point" });
  const moreSettings = item.moreSettings();
  await moreSettings.opener().click();
  await expect(moreSettings.root).toBeVisible();

  await item.root.hover();
  await page.mouse.wheel(0, 400);

  await expect(moreSettings.opener()).not.toBeInViewport();
  await expect(moreSettings.root).toBeHidden();
});

test("A dropdown in the settings closes without closing the settings", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder().variableSlider({}, "the_slider");
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);
  const item = await new AppPage(page).getUniqueItemSettings({
    id: "the_slider",
  });
  const moreSettings = item.moreSettings();
  await moreSettings.opener().click();
  const playback = moreSettings.root.getByRole("combobox", {
    name: "Playback",
  });
  const options = page.getByRole("listbox");

  await playback.click();
  await expect(options).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(options).toBeHidden();
  await expect(moreSettings.root).toBeVisible();

  await playback.click();
  await page.getByRole("option", { name: "Back and forth" }).click();
  await expect(options).toBeHidden();
  await expect(playback).toHaveText("Back and forth");
  await expect(moreSettings.root).toBeVisible();
});

test("An open dropdown in the settings keeps the sidebar from scrolling", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  const folder = scene.folder();
  folder.variableSlider({}, "the_slider");
  // Enough items that the sidebar scrolls.
  for (let i = 0; i < 12; i += 1) folder.point();
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);
  const item = await new AppPage(page).getUniqueItemSettings({
    id: "the_slider",
  });
  const moreSettings = item.moreSettings();
  await moreSettings.opener().click();
  await item.root.hover();
  await moreSettings.root
    .getByRole("combobox", { name: "Playback" })
    .press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();

  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(500);

  await expect(moreSettings.root).toBeVisible();
  await expect(page.getByRole("listbox")).toBeVisible();
});

test.describe("In a narrow window", () => {
  // Also the width of a 1280px desktop window at 400% zoom.
  test.use({ viewport: { width: 320, height: 667 } });

  test("the settings aren't cut off on the right", async ({
    page,
    prepareScene,
  }) => {
    const scene = new SceneBuilder();
    scene.folder().vector({}, "the_vector");
    await page.goto(`/${await prepareScene(scene)}`);
    const item = await new AppPage(page).getUniqueItemSettings({
      id: "the_vector",
    });
    const settings = item.moreSettings();

    await settings.opener().click();

    for (const name of ["Use Expression", "Show Z-Bias Description"]) {
      const button = settings.root.getByRole("button", { name }).first();
      await expect(button).toBeInViewport({ ratio: 1 });
    }
  });
});
