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
  // The last Tab stop of a folder that isn't empty.
  const description = folder.field("Description");

  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await description.focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("group", { name: "F2" })).toBeFocused();

  await toggle.click();
  await description.focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("group", { name: "P1" })).toBeFocused();
});
