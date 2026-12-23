import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import type { Fixtures } from "@/fixtures/users";
import AppPage from "@/utils/pages/AppPage";

/** A Point's Coordinates field holding `coords`, focused. */
const focusCoords = async (
  page: Page,
  prepareScene: Fixtures["prepareScene"],
  coords: string,
) => {
  const scene = new SceneBuilder();
  scene.folder().point({ description: "SomePoint", coords });
  const key = await prepareScene(scene.json());
  await page.goto(`/${key}`);
  const app = new AppPage(page);
  const item = await app.getUniqueItemSettings({ description: "SomePoint" });
  const mf = item.field("Coordinates");
  await mf.click();
  await expect(mf).toBeFocused();
  return mf;
};

/** An empty Point's Coordinates field, focused. */
const focusEmptyCoords = (page: Page, prepareScene: Fixtures["prepareScene"]) =>
  focusCoords(page, prepareScene, "");

export { focusCoords, focusEmptyCoords };
