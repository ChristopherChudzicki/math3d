import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import { test } from "@/fixtures/users";
import { descriptionsOf, textboxIn } from "@/utils/mathfield";
import AppPage from "@/utils/pages/AppPage";

test("an error tooltip typesets the names in its message", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder().point({
    description: "P",
    coords: String.raw`\left[\hat{e}_{r},v_{\theta},0\right]`,
  });
  const key = await prepareScene(scene.json());
  await page.goto(`/${key}`);
  const app = new AppPage(page);
  const item = await app.getUniqueItemSettings({ description: "P" });
  const field = item.field("Coordinates");
  await field.focus();

  const tooltip = page.getByRole("tooltip");
  await expect(tooltip.locator(".ML__latex")).toHaveCount(2);
  // The description is MathLive's spoken form, not the LaTeX.
  await expect
    .poll(() => descriptionsOf(textboxIn(field)))
    .toEqual([expect.stringMatching(/^Undefined symbols .+, .+ theta$/)]);
});
