import { test } from "@/fixtures/users";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import AppPage from "@/utils/pages/AppPage";

test("Tab skips a collapsed folder's contents and returns to them once it opens", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene
    .folder({ description: "F1", isCollapsed: "true" })
    .point({ description: "P1" });
  scene.folder({ description: "F2" });
  const key = await prepareScene(scene.json());
  await page.goto(`/${key}`);

  const folder = await new AppPage(page).getUniqueItemSettings({
    description: "F1",
  });
  const toggle = folder.root.getByRole("button", { name: "Folder contents" });
  const description = folder.field("Description");
  const add = page.getByRole("button", { name: "Add object to folder F1" });

  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await description.focus();
  await page.keyboard.press("Tab");
  await expect(add).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("group", { name: "F2" })).toBeFocused();

  await toggle.click();
  await add.focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("group", { name: "P1" })).toBeFocused();
});
