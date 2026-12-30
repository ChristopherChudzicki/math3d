import { assert, expect, test } from "vitest";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import { renderTestApp, screen, user, waitFor, within } from "@/test_util";

test("Add Object offers every addable type, in order", async () => {
  await renderTestApp("/");
  await user.click(await screen.findByRole("button", { name: "Add Object" }));
  const menu = await screen.findByRole("menu", { name: "Add Object" });
  expect(
    within(menu)
      .getAllByRole("menuitem")
      .map((el) => el.textContent),
  ).toEqual([
    "Point",
    "Line",
    "Vector",
    "Parametric Curve",
    "Parametric Surface",
    "Explicit Surface",
    "Explicit Surface (Polar)",
    "Implicit Surface",
    "Vector Field",
    "Variable or Function",
    "Piecewise Function",
    "Variable Slider",
    "Toggle Switch",
    "Folder",
  ]);
});

test("Piecewise Function adds a Variable holding a two-piece cases", async () => {
  const { store } = await renderTestApp("/");
  await user.click(await screen.findByRole("button", { name: "Add Object" }));
  await user.click(
    await screen.findByRole("menuitem", { name: "Piecewise Function" }),
  );
  const { items, activeItemId } = store.getState().scene;
  assert(activeItemId);
  expect(items[activeItemId]).toMatchObject({
    type: MIT.Variable,
    properties: {
      description: "Piecewise Function",
      value: {
        type: "assignment",
        lhs: "f\\left(x\\right)",
        rhs: String.raw`\begin{cases}\placeholder{}&\placeholder{}\\\placeholder{}&\text{otherwise}\end{cases}`,
      },
    },
  });
});

test("Escape closes the menu and returns to Add Object", async () => {
  await renderTestApp("/");
  const button = await screen.findByRole("button", { name: "Add Object" });
  await user.click(button);
  await screen.findByRole("menu");

  await user.keyboard("{Escape}");

  await waitFor(() => expect(button).toHaveFocus());
});
