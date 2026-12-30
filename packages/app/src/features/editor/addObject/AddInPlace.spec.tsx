import { expect, test } from "vitest";
import { SceneBuilder, seedDb } from "@math3d/mock-api";
import { renderTestApp, screen, user, waitFor, within } from "@/test_util";
import {
  findItemByDescription,
  getItemByDescription,
} from "@/test_util/mathItems";

const setup = async () => {
  const scene = new SceneBuilder();
  scene
    .folder({ description: "Curves" })
    .point({ description: "P1" })
    .point({ description: "P2" });
  scene.folder({ description: "Surfaces" }).point({ description: "P3" });
  const { key } = await seedDb.withScene(scene.json());
  await renderTestApp(`/${key}`);
  await findItemByDescription("P1");
};

/** Presses on part of an item that has no control. */
const pressBlankPart = (description: string) =>
  user.click(getItemByDescription(description));

const addInPlaceButtons = () =>
  screen
    .queryAllByRole("button", { name: /^Add object (after|to)/ })
    .map((button) => button.getAttribute("aria-label"));

const choose = async (button: string, type: string) => {
  await user.click(screen.getByRole("button", { name: button }));
  const menu = await screen.findByRole("menu");
  await user.click(within(menu).getByRole("menuitem", { name: type }));
};

const descriptions = () =>
  screen.getAllByLabelText("Description").map((x) => x.textContent);

test("The selected object, and only it, has an add button", async () => {
  await setup();
  expect(addInPlaceButtons()).toEqual([]);

  await pressBlankPart("P1");
  expect(addInPlaceButtons()).toEqual(["Add object after object 1, P1"]);

  await pressBlankPart("Surfaces");
  expect(addInPlaceButtons()).toEqual(["Add object to folder Surfaces"]);
});

test("The add button adds right after its object", async () => {
  await setup();
  await pressBlankPart("P1");

  await choose("Add object after object 1, P1", "Line");

  expect(descriptions()).toEqual([
    "Curves",
    "P1",
    "Line",
    "P2",
    "Surfaces",
    "P3",
  ]);
});

test("The end of the list adds last, whatever is selected", async () => {
  await setup();
  await pressBlankPart("P1");

  await choose("Add object at end of list", "Line");

  expect(descriptions()).toEqual([
    "Curves",
    "P1",
    "P2",
    "Surfaces",
    "P3",
    "Line",
  ]);
});

/** What the "New object" marker is on; undefined if there is none. */
const markedPlace = () => {
  const marker = screen.queryByText("New object");
  if (!marker) return undefined;
  const item = ["Curves", "P1", "P2", "Surfaces", "P3"].find((description) =>
    getItemByDescription(description).parentElement?.contains(marker),
  );
  return item ?? "end";
};

test("While Add Object is open, a marker shows where the object goes", async () => {
  await setup();
  const open = async () => {
    await user.click(screen.getByRole("button", { name: "Add Object" }));
    await screen.findByText("New object");
  };
  expect(markedPlace()).toBeUndefined();

  await open();
  expect(markedPlace()).toBe("end");

  await user.keyboard("{Escape}");
  await waitFor(() => expect(markedPlace()).toBeUndefined());

  await pressBlankPart("P1");
  await open();
  expect(markedPlace()).toBe("P1");
});

test("Add Object is described by the place it adds", async () => {
  await setup();
  const button = screen.getByRole("button", { name: "Add Object" });
  expect(button).toHaveAccessibleDescription("Adds at end of list");

  await pressBlankPart("P1");
  expect(button).toHaveAccessibleDescription("Adds after object 1, P1");

  await pressBlankPart("Surfaces");
  expect(button).toHaveAccessibleDescription("Adds to folder Surfaces");
});

test("Setup objects have no add buttons", async () => {
  await setup();
  await user.click(screen.getByRole("tab", { name: "Setup" }));

  await user.click(screen.getByTestId("settings-camera"));

  expect(screen.queryByRole("button", { name: /^Add object/ })).toBeNull();
});

test("Removing an object doesn't leave it selected", async () => {
  await setup();
  const p1 = getItemByDescription("P1");
  await user.click(within(p1).getByRole("button", { name: "Remove Object" }));

  await choose("Add Object", "Line");

  expect(descriptions()).toEqual(["Curves", "P2", "Surfaces", "P3", "Line"]);
});
