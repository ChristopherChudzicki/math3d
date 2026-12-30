import { expect } from "@playwright/test";
import { test } from "@/fixtures/users";
import { manyPoints, settingsOf } from "@/utils/addObject";

test("Removing an object from the keyboard focuses the next one", async ({
  page,
  prepareScene,
}) => {
  await page.goto(`/${await prepareScene(manyPoints(3).json())}`);
  const { root } = await settingsOf(page, "A0");

  await root.getByRole("button", { name: "Remove Object" }).press("Enter");

  await expect(
    page.getByRole("group", { name: "Object 1, A1", exact: true }),
  ).toBeFocused();
});
