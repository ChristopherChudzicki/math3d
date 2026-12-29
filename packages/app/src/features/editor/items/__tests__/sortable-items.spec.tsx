import {
  mathItemConfigs as configs,
  MathItemType as MIT,
} from "@math3d/mathitem-configs";
import { makeItem, seedDb } from "@math3d/mock-api";
import { renderTestApp, screen, user } from "@/test_util";
import {
  findItemByTestId,
  getItemByTestId,
  setupItemTest,
} from "@/test_util/mathItems";

test("An item's drag wrapper is a named group with instructions", async () => {
  const { item, form } = await setupItemTest(MIT.Point);
  // Not a button: WebKit leaves a button's descendants out of the
  // accessibility tree, so every control in the item would be missing.
  const wrapper = screen.getByRole("group", {
    name: item.properties.description,
  });
  expect(wrapper).toContainElement(form);
  expect(wrapper).toHaveAccessibleDescription(/press the space bar/);
});

test("An item without a description is named by its type", async () => {
  const item = makeItem(MIT.Point, { description: "" });
  const scene = await seedDb.withSceneFromItems([item]);
  await renderTestApp(`/${scene.key}`);
  const form = await findItemByTestId(item.id);
  const { label } = configs[MIT.Point];
  expect(screen.getByRole("group", { name: label })).toContainElement(form);
  expect(form).toHaveAccessibleName(`Settings for ${label}`);
});

test("Each built-in axis and grid form has its own name", async () => {
  await renderTestApp("/");
  await user.click(await screen.findByRole("tab", { name: "Setup" }));
  const names = {
    "axis-x": "Settings for Axis x",
    "axis-y": "Settings for Axis y",
    "axis-z": "Settings for Axis z",
    "grid-xy": "Settings for Grid x y",
    "grid-yz": "Settings for Grid y z",
    "grid-zx": "Settings for Grid z x",
  };
  await findItemByTestId("axis-x");
  Object.entries(names).forEach(([id, name]) =>
    expect(getItemByTestId(id)).toHaveAccessibleName(name),
  );
});
