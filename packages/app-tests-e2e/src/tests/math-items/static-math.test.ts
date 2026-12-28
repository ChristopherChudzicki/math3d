import { test } from "@/fixtures/users";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import invariant from "tiny-invariant";
import AppPage from "@/utils/pages/AppPage";

test("Computed values, axes and grids read as text to a screen reader", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  const folder = scene.folder();
  const assign = (lhs: string, rhs: string) => ({
    value: { type: "assignment" as const, lhs, rhs },
  });
  folder.variable(assign("v", String.raw`\left[1,2-5\right]`), "vector");
  // MathLive alone spells these two out, letter by letter.
  folder.variable(assign("b", "1<2"), "boolean");
  const infinities = String.raw`\left[\frac{1}{0},-\frac{1}{0}\right]`;
  folder.variable(assign("n", infinities), "infinite");
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);

  const app = new AppPage(page);
  const reads = async (id: string, text: RegExp) => {
    const { root } = await app.getUniqueItemSettings({ id });
    await expect(root).toMatchAriaSnapshot(`- text: ${text}`);
  };
  await reads("vector", /^\[1 comma minus 3\]$/);
  await reads("boolean", /^true$/);
  await reads("infinite", /^\[Infinity comma minus Infinity\]$/);

  await page.getByRole("tab", { name: "Setup" }).click();
  await reads("axis-x", /^Axis 'X'/);
  await reads("axis-y", /^Axis 'Y'/);
  await reads("grid-xy", /^Axes 'X' 'Y'$/);
});

test("A computed matrix copies as LaTeX", async ({ page, prepareScene }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const scene = new SceneBuilder();
  const rhs = String.raw`\left[\left[1,2\right],\left[3,4\right]\right]`;
  scene
    .folder()
    .variable({ value: { type: "assignment", lhs: "m", rhs } }, "matrix");
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);

  const { root } = await new AppPage(page).getUniqueItemSettings({
    id: "matrix",
  });
  const matrix = root.getByText("matrix row 1").locator("..");
  const box = await matrix.boundingBox();
  invariant(box);
  await page.mouse.move(box.x + 3, box.y + box.height / 2);
  await page.mouse.down();
  // Longer than the press that starts a drag of the item.
  await page.waitForTimeout(300);
  await page.mouse.move(box.x + box.width - 3, box.y + box.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  await page.keyboard.press("ControlOrMeta+c");

  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe("\\begin{bmatrix}\n1 & 2 \\\\\n3 & 4\n\\end{bmatrix}");
});
