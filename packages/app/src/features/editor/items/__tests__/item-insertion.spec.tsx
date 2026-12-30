import { MathItemType as MIT } from "@math3d/mathitem-configs";
import {
  act,
  fireEvent,
  renderTestApp,
  screen,
  user,
  within,
} from "@/test_util";
import * as _ from "lodash-es";
import { seedDb, makeItem } from "@math3d/mock-api";
import { faker } from "@faker-js/faker/locale/en";
import {
  addItem,
  clickRemoveItem,
  findItemByDescription,
  getActiveItem,
  getItemByDescription,
  getItemByTestId,
} from "@/test_util/mathItems";

test("setup renders 9 points in 3 folders", async () => {
  await renderTestApp("/test_folders");

  await findItemByDescription("F1");
  const descriptions = screen
    .getAllByLabelText("Description")
    .map((x) => x.textContent);
  const expected = "F1 P1a P1b F2 P2a P2b F3 P3a P3b".split(" ");
  expect(descriptions).toStrictEqual(expected);
});

const activateItem = (description: string): (() => Promise<void>) => {
  return async () => {
    const item = getItemByDescription(description);
    const descriptionField = within(item).getByLabelText("Description");
    await user.click(descriptionField);
  };
};

test.each([
  {
    beforeAdd: async () => {},
    itemToAdd: "Point",
    expected: "F1 P1a P1b F2 P2a P2b F3 P3a P3b Point",
    description: "[active item = None] Point insertion occurs at end",
  },
  {
    beforeAdd: activateItem("P2a"),
    itemToAdd: "Point",
    expected: "F1 P1a P1b F2 P2a Point P2b F3 P3a P3b",
    description: "[active item != Folder] items are inserted after activeItem",
  },
  {
    beforeAdd: activateItem("F2"),
    itemToAdd: "Point",
    expected: "F1 P1a P1b F2 Point P2a P2b F3 P3a P3b",
    description:
      "[active item = folder] items are inserted first in the active folder",
  },
  {
    beforeAdd: async () => {},
    itemToAdd: "Folder",
    expected: "F1 P1a P1b F2 P2a P2b F3 P3a P3b Folder",
    description: "[Active Item = None] Folder insertion occurs at end",
  },
  {
    beforeAdd: activateItem("P2a"),
    itemToAdd: "Folder",
    expected: "F1 P1a P1b F2 P2a P2b Folder F3 P3a P3b",
    description:
      "[Active Item != Folder] folders are inserted after activeItem's parent folder",
  },
  {
    beforeAdd: activateItem("F2"),
    itemToAdd: "Folder",
    expected: "F1 P1a P1b F2 P2a P2b Folder F3 P3a P3b",
    description: "[Active Item = Folder] folders are inserted after it",
  },
])("$description", async ({ itemToAdd, expected, beforeAdd }) => {
  await renderTestApp("/test_folders");

  await findItemByDescription("F1");
  await beforeAdd();
  await addItem(itemToAdd);

  const descriptions = screen
    .getAllByLabelText("Description")
    .map((x) => x.textContent);

  expect(descriptions).toHaveLength(10);
  expect(descriptions).toStrictEqual(expected.split(" "));
});

test("Newly inserted item is activated", async () => {
  await renderTestApp("/test_folders");

  /**
   * The behaviors associated with "being active item" are
   *  - a little bit of styling
   *  - insertion
   *
   * We'll make assertions about the insertion part.
   */

  await findItemByDescription("P2a");
  await activateItem("P2a")();
  await addItem("Point");
  await addItem("Line");

  const descriptions = screen
    .getAllByLabelText("Description")
    .map((x) => x.textContent);

  const expected = "F1 P1a P1b F2 P2a Point Line P2b F3 P3a P3b";
  expect(descriptions).toHaveLength(11);
  expect(descriptions).toStrictEqual(expected.split(" "));
});

test("Inserting items after deletion---active item resets", async () => {
  await renderTestApp("/test_folders");
  const p2b = await findItemByDescription("P2b");
  const description = within(p2b).getByLabelText("Description");
  await user.click(description);
  await clickRemoveItem(p2b);
  await addItem("Line");
  const line = getItemByDescription("Line");
  expect(line).toBeDefined();

  const descriptions = screen
    .getAllByLabelText("Description")
    .map((x) => x.textContent);

  /**
   * P2b was active, but then we removed it.
   * ActiveItem should reset, so Line should be at the bottom of the last folder
   */
  const expected = "F1 P1a P1b F2 P2a F3 P3a P3b Line";
  expect(descriptions).toHaveLength(9);
  expect(descriptions).toStrictEqual(expected.split(" "));
});

const permanentItems = [
  {
    itemId: "axes",
  },
  {
    itemId: "axis-x",
  },
];

test.each(permanentItems)(
  "Cannot insert items into permanent folders",
  async ({ itemId }) => {
    // insertion should be allowed but should be into default folder and refocus tab
    const { store } = await renderTestApp("/");
    await findItemByDescription("Explicit Surface");
    await user.click(screen.getByRole("tab", { name: "Setup" }));
    const item = getItemByTestId(itemId);
    const description = within(item).getByLabelText("Description");
    await user.click(description);
    expect(getActiveItem(store)?.id).toBe(itemId);
    const order0 = store.getState().scene.order;
    await addItem("Point");
    const order1 = store.getState().scene.order;
    expect(order1).toEqual({
      ...order0,
      initialFolder: [...order0.initialFolder, expect.any(String)],
    });
  },
);

test.each(permanentItems)("Removing items", async ({ itemId }) => {
  await renderTestApp("/");
  const removeBtnLabel = "Remove Object";
  within(await findItemByDescription("Explicit Surface")).getByRole("button", {
    name: removeBtnLabel,
  });
  await user.click(screen.getByRole("tab", { name: "Setup" }));
  const item = getItemByTestId(itemId);
  const removeBtn = within(item).getByRole("button", {
    name: removeBtnLabel,
  });
  expect(removeBtn).toHaveClass("hidden");
  expect(removeBtn).toBeDisabled();
});

/** Space or Enter on a movable item picks it up, which renders a second copy. */
const countCopiesAfterKey = async (
  item: HTMLElement,
  init: KeyboardEventInit,
) => {
  fireEvent.keyDown(item, init);
  // The copy renders at once, but dnd-kit goes on updating state for a moment.
  // Outside `act`, those updates log a console error, which fails the test.
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
  });
  return document.querySelectorAll(`[data-testid="${item.dataset.testid}"]`)
    .length;
};

test("Space picks up an item that can be moved", async () => {
  await renderTestApp("/");
  const surface = await findItemByDescription("Explicit Surface");
  expect(await countCopiesAfterKey(surface, { code: "Space" })).toBe(2);
});

// Enter held on Remove goes on repeating on the next item, which takes focus.
test("Enter held since before doesn't pick up an item", async () => {
  await renderTestApp("/");
  const surface = await findItemByDescription("Explicit Surface");
  expect(
    await countCopiesAfterKey(surface, { code: "Enter", repeat: true }),
  ).toBe(1);
});

test.each(permanentItems)(
  "Cannot move permanent folders or their items",
  async ({ itemId }) => {
    await renderTestApp("/");
    await findItemByDescription("Explicit Surface");
    await user.click(screen.getByRole("tab", { name: "Setup" }));
    const item = getItemByTestId(itemId);
    expect(item.closest('[aria-roledescription="sortable"]')).toBeNull();
    // Assistive technology announces everything inside an aria-disabled
    // element as disabled.
    expect(item.closest('[aria-disabled="true"]')).toBeNull();
    expect(await countCopiesAfterKey(item, { code: "Space" })).toBe(1);
  },
);

test.each([
  {
    items: [makeItem(MIT.Point)],
    isRemoveDisabled: true,
  },
  {
    items: [],
    isRemoveDisabled: false,
  },
])("Cannot delete non-empty folders", async ({ items, isRemoveDisabled }) => {
  const scene = await seedDb.withSceneFromItems(items);
  await renderTestApp(`/${scene.key}`);
  const folder = await findItemByDescription("Folder");
  const removeBtn = within(folder).getByRole<HTMLButtonElement>("button", {
    name: "Remove Object",
  });
  expect(removeBtn.disabled).toBe(isRemoveDisabled);
});

test("Inserted item id is not already used", async () => {
  const count = faker.number.int({ min: 1, max: 10 });
  const items = _.times(count, () => makeItem(MIT.Point));
  const scene = await seedDb.withSceneFromItems(items);
  const { store } = await renderTestApp(`/${scene.key}`);
  await findItemByDescription("Folder");
  const idsA = Object.keys(store.getState().scene.items).map((x) => +x);

  await addItem("Point");
  const idsB = Object.keys(store.getState().scene.items).map((x) => +x);
  const maxIdA = Math.max(...idsA);
  expect([...idsA, maxIdA + 1]).toEqual(idsB);
});
