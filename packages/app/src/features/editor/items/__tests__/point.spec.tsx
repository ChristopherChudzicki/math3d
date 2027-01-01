import { MathItem, MathItemType as MIT } from "@math3d/mathitem-configs";
import {
  nodeId,
  pasteText,
  renderTestApp,
  screen,
  user,
  within,
} from "@/test_util";
import { seedDb, makeItem } from "@math3d/mock-api";
import { assertNotNil } from "@/util/predicates";
import {
  findItemByDescription,
  getItemByDescription,
  itemEntries,
} from "@/test_util/mathItems";

test.each([
  {
    coordsString: String.raw`\left[1,2,3\right]`,
    coords: [[1, 2, 3]],
    numParseErrors: 0,
    numEvalErrors: 0,
  },
  {
    coordsString: "[1,2,3",
    coords: undefined,
    numParseErrors: 1,
    numEvalErrors: 0,
  },
  {
    coordsString: String.raw`2^{\left[1,2,3\right]}`,
    coords: undefined,
    numParseErrors: 0,
    numEvalErrors: 1,
  },
])(
  "initial coords evaluation/errors are correct; text=$coordsString",
  async ({ coordsString, coords, numParseErrors, numEvalErrors }) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const item = makeItem(MIT.Point, { coords: coordsString });
    const id = nodeId(item);
    const scene = await seedDb.withSceneFromItems([item]);
    const { store } = await renderTestApp(`/${scene.key}`);

    await findItemByDescription(item.properties.description);
    const mathScope = store.mathScope.get();
    expect(itemEntries(mathScope.errors).size).toBe(
      numEvalErrors + numParseErrors,
    );
    expect(mathScope.results.get(id("coords"))).toStrictEqual(coords);
  },
);

test.each([
  {
    coordsString: String.raw`\left[1,2,3\right]`,
    coords: [[1, 2, 3]],
    numParseErrors: 0,
    numEvalErrors: 0,
  },
  {
    coordsString: "[1,2,3",
    coords: undefined,
    numParseErrors: 1,
    numEvalErrors: 0,
  },
  {
    coordsString: String.raw`2^{\left[1,2,3\right]}`,
    coords: undefined,
    numParseErrors: 0,
    numEvalErrors: 1,
  },
])(
  "coords evaluation/errors update on text change; text='$coordsString'",
  async ({ coords, coordsString, numEvalErrors, numParseErrors }) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const item = makeItem(MIT.Point);
    const id = nodeId(item);
    const scene = await seedDb.withSceneFromItems([item]);
    const { store } = await renderTestApp(`/${scene.key}`);

    const coordsInput = await screen.findByLabelText("Coordinates");
    const mathScope = store.mathScope.get();

    await pasteText(coordsInput, coordsString);
    expect(itemEntries(mathScope.errors).size).toBe(
      numEvalErrors + numParseErrors,
    );
    expect(mathScope.results.get(id("coords"))).toStrictEqual(coords);
  },
);

test("Adding items adds to mathScope", async () => {
  const scene = await seedDb.withSceneFromItems([]);
  const { store } = await renderTestApp(`/${scene.key}`);

  await user.click(await screen.findByRole("button", { name: "Add Object" }));
  const menu = await screen.findByRole("menu");
  const addPoint = await within(menu).findByText("Point");
  await user.click(addPoint);

  const items = Object.values(store.getState().scene.items);
  expect(items).toHaveLength(2); // point + folder
  const point = Object.values(items).find(
    (item) => item.type === MIT.Point,
  ) as MathItem<MIT.Point>;
  assertNotNil(point);
  const id = nodeId(point);
  getItemByDescription(point.properties.description);
  const mathScope = store.mathScope.get();
  expect(mathScope.results.get(id("coords"))).toStrictEqual([[0, 0, 0]]);
  expect(itemEntries(mathScope.errors).size).toBe(0);
});

test("Deleting items removes them from mathScope", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const point = makeItem(MIT.Point, {
    label: "Point 123",
    coords: String.raw`\left[1,2,3\right]`,
    size: "1+",
    opacity: String.raw`2^{\left[1,2,3\right]}`,
  });
  const scene = await seedDb.withSceneFromItems([point]);
  const { store } = await renderTestApp(`/${scene.key}`);

  const item = await findItemByDescription(point.properties.description);
  const mathScope = store.mathScope.get();
  expect(itemEntries(mathScope.results).size).toBeGreaterThan(1); // point + folder's isCollapsed
  expect(itemEntries(mathScope.errors).size).toBeGreaterThan(0);

  const remove = within(item).getByLabelText("Remove Object");
  await user.click(remove);
  expect(itemEntries(mathScope.results).size).toBe(1); // folder's isCollapsed
  expect(itemEntries(mathScope.errors).size).toBe(0);
  expect(item).not.toBeInTheDocument();
});
