import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import type { Fixtures } from "@/fixtures/users";
import AppPage from "@/utils/pages/AppPage";

/** An empty Point's Coordinates field, focused. */
const focusEmptyCoords = async (
  page: Page,
  prepareScene: Fixtures["prepareScene"],
) => {
  const scene = new SceneBuilder();
  scene.folder().point({ description: "SomePoint", coords: "" });
  const key = await prepareScene(scene.json());
  await page.goto(`/${key}`);
  const app = new AppPage(page);
  const item = await app.getUniqueItemSettings({ description: "SomePoint" });
  const mf = item.field("Coordinates");
  await mf.click();
  await expect(mf).toBeFocused();
  return mf;
};

export { focusEmptyCoords };
