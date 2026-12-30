import { test } from "@/fixtures/users";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import AppPage from "@/utils/pages/AppPage";
import { getLatex } from "@/utils/selectors";

test("create, extend and trim a piecewise function from Add Object", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder();
  const key = await prepareScene(scene.json());
  await page.goto(`/${key}`);

  await page.getByRole("button", { name: "Add Object", exact: true }).click();
  await page.getByRole("menuitem", { name: "Piecewise Function" }).click();
  const item = await new AppPage(page).getUniqueItemSettings({
    description: "Piecewise Function",
  });
  const rhs = item.field("Value (right-hand side)");

  await rhs.click();
  await rhs.press("Home");
  await rhs.press("Tab");
  await rhs.pressSequentially("x^2");
  await rhs.press("Tab");
  await rhs.pressSequentially("x<0");
  await rhs.press("Tab");
  await rhs.pressSequentially("x");
  await expect
    .poll(() => rhs.evaluate(getLatex))
    .toBe(String.raw`\begin{cases}x^2 & x<0\\ x & \text{otherwise}\end{cases}`);
  await expect(rhs).not.toHaveClass(/has-error/);

  // Back to the first piece's condition, then a piece below it.
  await rhs.press("Shift+Tab");
  await page.getByRole("button", { name: "Add piece below" }).click();
  await rhs.pressSequentially("2");
  await rhs.press("Tab");
  await rhs.pressSequentially("x<1");
  await expect
    .poll(() => rhs.evaluate(getLatex))
    .toBe(
      String.raw`\begin{cases}x^2 & x<0\\ 2 & x<1\\ x & \text{otherwise}\end{cases}`,
    );
  await expect(rhs).not.toHaveClass(/has-error/);

  // The caret is in the middle piece.
  await page.getByRole("button", { name: "Remove piece" }).click();
  await expect
    .poll(() => rhs.evaluate(getLatex))
    .toBe(String.raw`\begin{cases}x^2 & x<0\\ x & \text{otherwise}\end{cases}`);
  await expect(rhs).not.toHaveClass(/has-error/);
});
