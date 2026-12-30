import type { Locator, Page } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import AppPage from "@/utils/pages/AppPage";
import type ItemSettings from "@/utils/pages/ItemSettings";

const addObject = async (
  page: Page,
  label: string,
  button = "Add Object",
): Promise<void> => {
  // From the keyboard, which is the only way to reach some of them.
  await page.getByRole("button", { name: button, exact: true }).press("Enter");
  await page.getByRole("menuitem", { name: label, exact: true }).click();
};

const settingsOf = (page: Page, description: string): Promise<ItemSettings> =>
  new AppPage(page).getUniqueItemSettings({ description });

const keyboardToggle = (page: Page): Locator =>
  page.getByTestId("toggle-keyboard-button");

const mathKeyboard = (page: Page): Locator =>
  page.locator(".ML__keyboard .MLK__plate");

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (!found) throw new Error("Expected the element to be drawn");
  return { ...found, bottom: found.y + found.height };
};

/** A folder of `count` points, enough to scroll the list. */
const manyPoints = (count: number): SceneBuilder => {
  const scene = new SceneBuilder();
  const folder = scene.folder();
  for (let i = 0; i < count; i += 1) folder.point({ description: `A${i}` });
  return scene;
};

export { addObject, box, keyboardToggle, manyPoints, mathKeyboard, settingsOf };
