import type { Locator, Page } from "@playwright/test";
import type { MathfieldElement } from "mathlive";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import type { Scene } from "@math3d/api";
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

/**
 * A Point's Coordinates field holding `coords` as a scene saved before the API
 * checked its math can: the API stores no text outside the grammar, so the
 * scene is changed on its way to the page.
 */
const focusStoredCoords = async (
  page: Page,
  prepareScene: Fixtures["prepareScene"],
  coords: string,
) => {
  await page.route("**/v1/scenes/*/", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const scene: Scene = await response.json();
    const stored = scene.items.map((item) =>
      item.type === "POINT"
        ? { ...item, properties: { ...item.properties, coords } }
        : item,
    );
    return route.fulfill({ response, json: { ...scene, items: stored } });
  });
  return focusCoords(page, prepareScene, "");
};

/** An empty Point's Coordinates field, focused. */
const focusEmptyCoords = (page: Page, prepareScene: Fixtures["prepareScene"]) =>
  focusCoords(page, prepareScene, "");

/**
 * The field's value once MathLive has reported the last key. It fires `input`
 * from a timer, and the app rewrites some values there.
 */
const reportedLatex = (mf: Locator) =>
  mf.evaluate(
    (el: MathfieldElement) =>
      new Promise<string>((resolve) => {
        setTimeout(() => resolve(el.getValue()));
      }),
  );

/** The element inside a math field that has its error and description. */
const textboxIn = (mf: Locator) => mf.getByRole("textbox");

/**
 * The texts that describe the textbox of a math field. They are outside its
 * shadow root, referred to by `ariaDescribedByElements`, which
 * `toHaveAccessibleDescription` doesn't read.
 */
const descriptionsOf = (textbox: Locator) =>
  textbox.evaluate(
    (el) => el.ariaDescribedByElements?.map((x) => x.textContent) ?? [],
  );

/** Expects a math field to have one description to match each of `patterns`. */
const expectDescriptions = (mf: Locator, patterns: RegExp[]) =>
  expect
    .poll(() => descriptionsOf(textboxIn(mf)))
    .toEqual(patterns.map((pattern) => expect.stringMatching(pattern)));

/**
 * Expects a math field to show that it has an error, as it does at once. Its
 * `aria-invalid` waits for a pause in typing.
 */
const expectError = (mf: Locator) => expect(mf).toHaveClass(/has-error/);
const expectNoError = (mf: Locator) => expect(mf).not.toHaveClass(/has-error/);

/**
 * What a math field shows: its math, or its placeholder. The field's own text
 * also has its name for screen readers.
 */
const contentOf = (mf: Locator) => mf.locator("[part=content]");

export {
  contentOf,
  descriptionsOf,
  expectDescriptions,
  expectError,
  expectNoError,
  focusCoords,
  focusEmptyCoords,
  focusStoredCoords,
  reportedLatex,
  textboxIn,
};
