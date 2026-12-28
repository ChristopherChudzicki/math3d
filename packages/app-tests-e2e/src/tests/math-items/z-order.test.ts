import { test } from "@/fixtures/users";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import { getByFieldLabel, getItemForm, getLatex } from "@/utils/selectors";

test("Check graphic zOrder values", async ({ page, prepareScene }) => {
  test.slow();

  const scene = new SceneBuilder();
  scene
    .folder({ description: "F1" })
    .point({ description: "F1_point" })
    .line({ description: "F1_line" })
    .explicitSurface({ description: "F1_surfaceA" })
    .implicitSurface({ description: "F1_surfaceB", zOrder: "4" });
  scene
    .folder({ description: "F2" })
    .point({ description: "F2_point" })
    .line({ description: "F2_line" })
    .parametricSurface({ description: "F2_surfaceA", zOrder: "100" })
    .explicitSurfacePolar({ description: "F2_surfaceB" });
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);

  /**
   * NOTE: Expected z-order order for this scene is below. Opaque graphics
   * come first; F1_surfaceB is the only opaque surface (an implicit surface's
   * default opacity is 1, the others' 0.75).
   *
   * item      default z-order     overridden z-order
   * ==================================================
   * Grid ZX        0                0
   * Grid YZ        1                1
   * Grid XY        2                2
   * Axis Z         3                3
   * Axis Y         4                4
   * Axis X         5                5
   * F1_point       9                9
   * F1_line        8                8
   * F1_surfaceA    13               13
   * F1_surfaceB    10                4
   * F2_point       7                7
   * F2_line        6                6
   * F2_surfaceA    12             100
   * F2_surfaceB    11              11
   */

  await test.step("Check z-order of F2_point (uses placeholder value)", async () => {
    const description = "F2_point";
    const item = getItemForm(page, { description });
    await item.getByRole("button", { name: "More Settings" }).click();

    const zOrder = getByFieldLabel(page, "Z-Order", { exact: true });
    expect(await zOrder.evaluate(getLatex)).toBe("");
    await expect(zOrder.locator("[part=content]")).toHaveText("7");
    await page.keyboard.press("Escape");
    await expect(zOrder).toHaveCount(0);
  });

  await test.step("Check z-order of F1_surfaceA (uses placeholder value)", async () => {
    const description = "F1_surfaceA";
    const item = getItemForm(page, { description });
    await item.getByRole("button", { name: "More Settings" }).click();

    const zOrder = getByFieldLabel(page, "Z-Order", { exact: true });
    expect(await zOrder.evaluate(getLatex)).toBe("");
    await expect(zOrder.locator("[part=content]")).toHaveText("13");
    await page.keyboard.press("Escape");
    await expect(zOrder).toHaveCount(0);
  });

  await test.step("Check z-order of F2_surfaceB (after the opaque F1_surfaceB)", async () => {
    const description = "F2_surfaceB";
    const item = getItemForm(page, { description });
    await item.getByRole("button", { name: "More Settings" }).click();

    const zOrder = getByFieldLabel(page, "Z-Order", { exact: true });
    expect(await zOrder.evaluate(getLatex)).toBe("");
    await expect(zOrder.locator("[part=content]")).toHaveText("11");
    await page.keyboard.press("Escape");
    await expect(zOrder).toHaveCount(0);
  });

  await test.step("Check z-order of F2_surfaceA (uses set value)", async () => {
    const description = "F2_surfaceA";
    const item = getItemForm(page, { description });
    await item.getByRole("button", { name: "More Settings" }).click();

    const zOrder = getByFieldLabel(page, "Z-Order", { exact: true });
    expect(await zOrder.evaluate(getLatex)).toBe("100");
    await expect(zOrder.locator("[part=content]")).toHaveText("100");
    await page.keyboard.press("Escape");
    await expect(zOrder).toHaveCount(0);
  });
});
