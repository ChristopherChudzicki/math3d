import { test } from "@/fixtures/users";
import { expect } from "@playwright/test";
import AppPage from "@/utils/pages/AppPage";
import { focusStoredCoords, reportedLatex } from "@/utils/mathfield";

test.use({ user: "worker" });

test("A save refused for math outside the grammar names the field, and goes through once it is fixed", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusStoredCoords(page, prepareScene, "2*t");
  const app = new AppPage(page);
  const refused = page.getByText(
    "Couldn’t save. The math for Coordinates in object 1 (“SomePoint”) has a critical error. Fix it, then save again.",
  );

  await page.keyboard.press("End");
  await page.keyboard.type("y");
  // Save sends what the field has reported, which lags a key.
  expect(await reportedLatex(mf)).toBe("2*ty");
  await app.sceneAction().click();
  await expect(refused).toBeVisible();

  // Deletes the `*`, the one character outside the grammar.
  await mf.click();
  await expect(mf).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Backspace");
  expect(await reportedLatex(mf)).toBe("2ty");
  await app.sceneAction().click();
  await expect(app.sceneAction()).toHaveAccessibleName("Saved!");
  await expect(refused).toBeHidden();
});
