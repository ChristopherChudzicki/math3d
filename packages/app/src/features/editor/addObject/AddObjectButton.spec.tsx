import { assert, expect, test } from "vitest";
import { addableTypes, MathItemType as MIT } from "@math3d/mathitem-configs";
import { renderTestApp, screen, user, waitFor, within } from "@/test_util";
import { addItem } from "@/test_util/mathItems";
import { entries } from "./entries";

const openMenu = async () => {
  await renderTestApp("/");
  await user.click(await screen.findByRole("button", { name: "Add Object" }));
  return screen.findByRole("menu", { name: "Add Object" });
};

const GROUPS = [
  {
    heading: "Points and curves",
    items: [
      ["Point", ""],
      ["Line", ""],
      ["Vector", ""],
      ["Parametric Curve", "\\vec{r}(t)"],
    ],
  },
  {
    heading: "Surfaces and fields",
    items: [
      ["Explicit Surface", "z=f(x,y)"],
      ["Explicit Surface (Polar)", "z=f(r,\\theta)"],
      ["Implicit Surface", "f(x,y,z)=g(x,y,z)"],
      ["Parametric Surface", "\\vec{r}(u,v)"],
      ["Vector Field", "\\vec{F}(x,y,z)"],
    ],
  },
  {
    heading: "Definitions",
    items: [
      ["Variable or Function", "f(x)=x^2"],
      ["Piecewise Function", ""],
      ["Variable Slider", ""],
      ["Toggle Switch", ""],
    ],
  },
];

test("Add Object groups the types, each described by its equation", async () => {
  const menu = await openMenu();

  GROUPS.forEach(({ heading, items }) => {
    const group = within(menu).getByRole("group", { name: heading });
    const found = within(group).getAllByRole("menuitem");
    expect(found).toHaveLength(items.length);
    items.forEach(([name, equation], i) => {
      expect(found[i]).toHaveAccessibleName(name);
      expect(found[i]).toHaveAccessibleDescription(equation);
    });
  });
  expect(within(menu).getAllByRole("menuitem").at(-1)).toHaveAccessibleName(
    "Folder",
  );
});

test("Every addable type is in the menu", () => {
  const types = entries.map(({ payload }) => payload.type);
  expect(addableTypes.filter((type) => !types.includes(type))).toEqual([]);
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

test("Escape returns to Add Object, even after an earlier add", async () => {
  await renderTestApp("/");
  const button = await screen.findByRole("button", { name: "Add Object" });
  await addItem("Point");
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  await user.click(button);
  await screen.findByRole("menu");

  await user.keyboard("{Escape}");

  await waitFor(() => expect(button).toHaveFocus());
});
