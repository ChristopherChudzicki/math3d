import { test } from "@/fixtures/users";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import AppPage from "@/utils/pages/AppPage";
import { faker } from "@faker-js/faker/locale/en";

test.use({ user: "worker" });
test.setTimeout(60_000);

test("Saving an existing scene scene", async ({ page, prepareScene }) => {
  const scene = new SceneBuilder();
  const initialDescription = faker.lorem.words(3);
  scene //
    .folder({ description: "Folder 1" })
    .point({ description: initialDescription });
  const newTitle = `Copy of ${scene.title}`;

  const key = await prepareScene(scene);
  await page.goto(`/${key}`);
  const app = new AppPage(page);

  await app.getUniqueItemSettings({ description: initialDescription });

  await test.step("Save scene", async () => {
    await app.moreSceneActions().click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
  });

  await test.step("Success dialog", async () => {
    const dialog = page.getByRole("dialog", { name: "Scene saved!" });
    await expect(dialog).toBeVisible();
    const url = await dialog
      .getByRole("textbox", { name: "Shareable URL" })
      .inputValue();

    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).not.toBeVisible();

    // Check that saving updated the current URL
    expect(page.url()).toBe(url);
    await expect(app.sceneTitle()).toHaveText(newTitle);
    return url;
  });

  await test.step("Reload saved scene", async () => {
    await page.reload();
    await expect(app.sceneTitle()).toHaveText(newTitle);
  });
  await test.step("Check old title same", async () => {
    await page.goto(`/${key}`);
    await expect(app.sceneTitle()).toHaveText(scene.title);
  });
});
