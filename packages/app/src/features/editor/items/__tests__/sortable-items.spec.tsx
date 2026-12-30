import {
  mathItemConfigs as configs,
  MathItemType as MIT,
} from "@math3d/mathitem-configs";
import { SceneBuilder, seedDb } from "@math3d/mock-api";
import { renderTestApp, screen, user, waitFor, within } from "@/test_util";
import {
  clickRemoveItem,
  findItemByTestId,
  getItemByTestId,
  setupItemTest,
} from "@/test_util/mathItems";

test("An item's drag wrapper is a named group with instructions", async () => {
  const { item, form } = await setupItemTest(MIT.Point);
  // Not a button: WebKit leaves a button's descendants out of the
  // accessibility tree, so every control in the item would be missing.
  const wrapper = screen.getByRole("group", {
    name: `Object 1, ${item.properties.description}`,
  });
  expect(wrapper).toContainElement(form);
  expect(wrapper).toHaveAccessibleDescription(/press the space bar/);
});

test("Objects are named by number, across folders, and folders aren't", async () => {
  const scene = new SceneBuilder();
  scene
    .folder({ description: "Curves" }, "curves")
    .point({ description: "P1" }, "p1")
    .vector({ description: "Wind\nblows east" }, "wind");
  // A new folder's description.
  scene
    .folder({ description: "Folder" }, "folder")
    .point({ description: "" }, "unnamed");
  const { key } = await seedDb.withScene(scene.json());
  await renderTestApp(`/${key}`);
  await findItemByTestId("p1");

  const { label } = configs[MIT.Point];
  const names = {
    curves: ["Folder Curves", "Folder Curves"],
    p1: ["Object 1, P1", `Object 1, ${label}`],
    wind: ["Object 2, Wind", `Object 2, ${configs[MIT.Vector].label}`],
    folder: ["Folder", "Folder"],
    unnamed: [`Object 3, ${label}`, `Object 3, ${label}`],
  };
  Object.entries(names).forEach(([id, [groupName, formName]]) => {
    const form = getItemByTestId(id);
    expect(form.closest("[role=group]")).toHaveAccessibleName(groupName);
    expect(form).toHaveAccessibleName(formName);
  });
});

test("Each object in Main shows its number", async () => {
  const scene = new SceneBuilder();
  scene.folder({}, "f1").point({}, "p1");
  scene.folder({}, "f2").point({}, "p2");
  const { key } = await seedDb.withScene(scene.json());
  await renderTestApp(`/${key}`);

  expect(within(await findItemByTestId("p1")).getByText("1")).toBeVisible();
  expect(within(getItemByTestId("p2")).getByText("2")).toBeVisible();
});

test.each([
  { removed: "p1", focused: "Object 1, P2", which: "the next object" },
  { removed: "p3", focused: "Object 2, P2", which: "the previous one" },
  { removed: "only", focused: "Folder Single", which: "the folder" },
])("Removing an object focuses $which", async ({ removed, focused }) => {
  const scene = new SceneBuilder();
  scene
    .folder({ description: "Points" })
    .point({ description: "P1" }, "p1")
    .point({ description: "P2" }, "p2")
    .point({ description: "P3" }, "p3");
  scene.folder({ description: "Single" }).point({}, "only");
  const { key } = await seedDb.withScene(scene.json());
  await renderTestApp(`/${key}`);

  await clickRemoveItem(await findItemByTestId(removed));

  await waitFor(() =>
    expect(document.activeElement).toHaveAccessibleName(focused),
  );
});

test("Each built-in axis and grid form has its own name", async () => {
  await renderTestApp("/");
  await user.click(await screen.findByRole("tab", { name: "Setup" }));
  const names = {
    "axis-x": "Axis x",
    "axis-y": "Axis y",
    "axis-z": "Axis z",
    "grid-xy": "Grid x y",
    "grid-yz": "Grid y z",
    "grid-zx": "Grid z x",
  };
  await findItemByTestId("axis-x");
  Object.entries(names).forEach(([id, name]) =>
    expect(getItemByTestId(id)).toHaveAccessibleName(name),
  );
});
