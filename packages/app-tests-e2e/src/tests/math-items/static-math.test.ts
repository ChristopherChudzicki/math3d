import { test } from "@/fixtures/users";
import { expect, type Locator } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import invariant from "tiny-invariant";
import AppPage from "@/utils/pages/AppPage";

test("Computed values, axes and grids are named with their spoken form", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  const folder = scene.folder();
  const assign = (lhs: string, rhs: string) => ({
    value: { type: "assignment" as const, lhs, rhs },
  });
  folder.variable(assign("v", String.raw`\left[1,2-5\right]`), "vector");
  // As bare letters, MathLive would spell these two out.
  folder.variable(assign("b", "1<2"), "boolean");
  const infinities = String.raw`\left[\frac{1}{0},-\frac{1}{0}\right]`;
  folder.variable(assign("n", infinities), "infinite");
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);

  const app = new AppPage(page);
  const reads = async (id: string, name: RegExp) => {
    const { root } = await app.getUniqueItemSettings({ id });
    await expect(root).toMatchAriaSnapshot(`- img ${name}`);
  };
  await reads("vector", /^\[1 comma minus 3\]$/);
  await reads("boolean", /^true$/);
  const { root: bool } = await app.getUniqueItemSettings({ id: "boolean" });
  const bodySize = await page.evaluate(
    () => getComputedStyle(document.body).fontSize,
  );
  await expect(bool.locator("math-span .ML__text").first()).toHaveCSS(
    "font-size",
    bodySize,
  );
  await reads("infinite", /^\[Infinity comma minus Infinity\]$/);

  await page.getByRole("tab", { name: "Setup" }).click();
  await reads("axis-x", /^'X'$/);
  await reads("axis-y", /^'Y'$/);
  await reads("grid-xy", /^'X' 'Y'$/);
});

test("A computed value follows its expression, in a box no taller than a field", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene
    .folder()
    .variable({ value: { type: "assignment", lhs: "a", rhs: "1+2" } }, "sum");
  const key = await prepareScene(scene);
  await page.goto(`/${key}`);

  const item = await new AppPage(page).getUniqueItemSettings({ id: "sum" });
  // A line box around the math would make it about 5px taller.
  const height = async (locator: Locator) =>
    (await locator.boundingBox())?.height;
  const equals = item.root.getByRole("img", { name: "equals" }).locator("..");
  expect(await height(equals)).toBeLessThan(
    (await height(item.field("Value (right-hand side)"))) ?? 0,
  );

  // MathLive (0.112.1) alone redraws a span whose text changes, and leaves a
  // name the page gave it.
  const drawn = item.root.locator("math-span .ML__latex").last();
  await expect(drawn).toHaveText("3");
  await item.field("Value (right-hand side)").pressSequentially("+1");
  await expect(drawn).toHaveText("4");
  await expect(item.root.getByRole("img", { name: "4" })).toBeVisible();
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
  const matrix = root.getByRole("img", { name: /matrix row 1/ });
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
