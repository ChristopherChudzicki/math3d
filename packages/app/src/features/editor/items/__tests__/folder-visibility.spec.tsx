import { expectToast, renderTestApp, screen, user, within } from "@/test_util";
import { SceneBuilder, seedDb } from "@math3d/mock-api";
import { findItemByTestId } from "@/test_util/mathItems";

const FOLDER_BUTTON = "Show folder graphics";

const renderScene = async (scene: SceneBuilder) => {
  const { key } = await seedDb.withScene(scene.json());
  const { store } = await renderTestApp(`/${key}`);
  return { store, folder: await findItemByTestId("f") };
};
const button = (item: HTMLElement, name: string) =>
  within(item).getByRole("button", { name });

test("The folder's button hides and shows its graphics, and leaves it open", async () => {
  const scene = new SceneBuilder();
  scene.folder({}, "f").point({}, "p");
  const { folder } = await renderScene(scene);
  const show = button(folder, FOLDER_BUTTON);
  const dot = button(await findItemByTestId("p"), "Show Graphic");
  expect(show).toHaveAttribute("aria-pressed", "true");

  await user.click(show);
  expect(show).toHaveAttribute("aria-pressed", "false");
  expect(dot).toHaveAttribute("aria-pressed", "false");
  expect(button(folder, "Folder contents")).toHaveAttribute(
    "aria-expanded",
    "true",
  );

  await user.click(show);
  expect(show).toHaveAttribute("aria-pressed", "true");
  expect(dot).toHaveAttribute("aria-pressed", "true");
});

test("A folder with no graphics has no show button", async () => {
  const scene = new SceneBuilder();
  scene.folder({}, "f").variable();
  const { folder } = await renderScene(scene);

  expect(button(folder, "Folder contents")).toBeVisible();
  expect(
    within(folder).queryByRole("button", { name: FOLDER_BUTTON }),
  ).toBeNull();
});

describe("Clicking an item in a hidden folder", () => {
  const visibleIn = (
    store: Awaited<ReturnType<typeof renderScene>>["store"],
    ids: string[],
  ) => {
    const { items } = store.getState().scene;
    return ids.map((id) => {
      const { properties } = items[id];
      return "visible" in properties && properties.visible;
    });
  };
  const clickDot = async (id: string) =>
    user.click(button(await findItemByTestId(id), "Show Graphic"));

  test("An item that is on is left alone; only the folder is shown", async () => {
    const scene = new SceneBuilder();
    scene
      .folder({ visible: false }, "f")
      .point(
        { calculatedVisibility: "1>0", useCalculatedVisibility: true },
        "p",
      );
    const { store } = await renderScene(scene);
    const { p } = store.getState().scene.items;
    await clickDot("p");

    expect(visibleIn(store, ["f"])).toEqual([true]);
    expect(store.getState().scene.items.p).toEqual(p);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  test("An item that is off turns on with the folder, and no other does", async () => {
    const scene = new SceneBuilder();
    scene
      .folder({ visible: false }, "f")
      .point({ visible: false }, "p")
      .point({ visible: false }, "q");
    const { store } = await renderScene(scene);
    await clickDot("p");

    expect(visibleIn(store, ["f", "p", "q"])).toEqual([true, true, false]);
  });

  test("Undo hides the folder again", async () => {
    const scene = new SceneBuilder();
    scene
      .folder({ visible: false }, "f")
      .point(
        { calculatedVisibility: "1<0", useCalculatedVisibility: true },
        "p",
      );
    const { store } = await renderScene(scene);
    const before = store.getState().scene.items;
    await clickDot("p");
    expect(visibleIn(store, ["f", "p"])).toEqual([true, true]);
    await expectToast("Shown by hand.");
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(store.getState().scene.items).toEqual(before);
  });

  test("Undo leaves the folder shown once another item in it was clicked", async () => {
    const scene = new SceneBuilder();
    scene
      .folder({ visible: false }, "f")
      .point(
        { calculatedVisibility: "1<0", useCalculatedVisibility: true },
        "p",
      )
      .point({ visible: false }, "q");
    const { store } = await renderScene(scene);
    await clickDot("p");
    await expectToast("Shown by hand.");
    await clickDot("q");
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(visibleIn(store, ["f", "q"])).toEqual([true, true]);
    expect(store.getState().scene.items.p.properties).toEqual(
      expect.objectContaining({ useCalculatedVisibility: true }),
    );
  });

  test("Its tooltip says that the folder is hidden", async () => {
    const scene = new SceneBuilder();
    scene.folder({ visible: false }, "f").point({}, "p");
    await renderScene(scene);
    await user.hover(button(await findItemByTestId("p"), "Show Graphic"));

    // The dot's tooltip waits 800 ms.
    expect(
      await screen.findByText(
        /Folder is hidden\. Click to show this object and the folder\./,
        {},
        { timeout: 2000 },
      ),
    ).toBeVisible();
  });
});
