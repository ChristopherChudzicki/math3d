import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import { test } from "@/fixtures/users";
import { hideGpu } from "@/utils/hideGpu";
import { colorfulPixelRatio } from "@/utils/colorfulPixelRatio";

// `/app/frame/:key` draws with three.js unless `?renderer=` names another, and
// marks the scene `data-scene-ready` once drawn and settled. Ready too early,
// a capture would be blank or half drawn.

test("by default it draws three.js, ready once drawn and settled", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder({ description: "Surface" }).explicitSurface();
  const key = await prepareScene(scene.json());

  await page.goto(`/app/frame/${key}`);
  const viewport = page.getByTestId("scene");
  await expect(viewport).toHaveAttribute("data-scene-ready", "true");
  await expect(viewport).toHaveAttribute("data-renderer", "threejs");
  const ready = await viewport.screenshot();
  // A default explicit surface; an empty scene reads 0.
  expect(await colorfulPixelRatio(ready)).toBeGreaterThan(0.1);
  await page.waitForTimeout(500);
  expect((await viewport.screenshot()).equals(ready)).toBe(true);
});

test("a renderer that can't start marks the frame failed, with no fallback", async ({
  page,
  prepareScene,
}) => {
  await hideGpu(page);
  const key = await prepareScene(new SceneBuilder().json());

  await page.goto(`/app/frame/${key}`);
  const viewport = page.getByTestId("scene");
  await expect(viewport).toHaveAttribute("data-scene-error", "unsupported");
  await expect(viewport).toHaveAttribute("data-renderer", "threejs");
  await expect(viewport).not.toHaveAttribute("data-scene-ready");
});
