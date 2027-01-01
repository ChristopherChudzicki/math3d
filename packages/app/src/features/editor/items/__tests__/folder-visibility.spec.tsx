import { renderTestApp, user, within } from "@/test_util";
import { SceneBuilder, seedDb } from "@math3d/mock-api";
import { findItemByTestId } from "@/test_util/mathItems";

const FOLDER_BUTTON = "Show folder graphics";

const renderScene = async (scene: SceneBuilder) => {
  const { key } = await seedDb.withScene(scene.json());
  await renderTestApp(`/${key}`);
};
const button = (item: HTMLElement, name: string) =>
  within(item).getByRole("button", { name });
const dot = async (id: string) =>
  button(await findItemByTestId(id), "Show Graphic");

test("The folder's button hides and shows its graphics, and leaves it open", async () => {
  const scene = new SceneBuilder();
  scene.folder({}, "f").point({}, "p").point({ visible: false }, "q");
  await renderScene(scene);
  const folder = await findItemByTestId("f");
  const show = button(folder, FOLDER_BUTTON);
  const dots = [await dot("p"), await dot("q")];
  const pressed = () =>
    [show, ...dots].map((el) => el.getAttribute("aria-pressed"));
  expect(pressed()).toEqual(["true", "true", "false"]);

  await user.click(show);
  expect(pressed()).toEqual(["false", "false", "false"]);
  expect(button(folder, "Folder contents")).toHaveAttribute(
    "aria-expanded",
    "true",
  );

  await user.click(show);
  expect(pressed()).toEqual(["true", "true", "true"]);
});

test("After the folder's button hides its graphics, clicking one shows only that one", async () => {
  const scene = new SceneBuilder();
  scene.folder({}, "f").point({}, "p").point({}, "q");
  await renderScene(scene);
  const folder = await findItemByTestId("f");
  const show = button(folder, FOLDER_BUTTON);
  await user.click(show);
  await user.click(await dot("q"));

  expect(await dot("p")).toHaveAttribute("aria-pressed", "false");
  expect(await dot("q")).toHaveAttribute("aria-pressed", "true");
  expect(show).toHaveAttribute("aria-pressed", "true");
});

test("The folder's button stays on while a graphic in it follows a false Calculated Visibility, until clicked", async () => {
  const scene = new SceneBuilder();
  scene.folder({}, "f").point(
    {
      visible: false,
      calculatedVisibility: "1<0",
      useCalculatedVisibility: true,
    },
    "p",
  );
  await renderScene(scene);

  expect(await dot("p")).toHaveAttribute("aria-pressed", "false");
  const show = button(await findItemByTestId("f"), FOLDER_BUTTON);
  expect(show).toHaveAttribute("aria-pressed", "true");

  await user.click(show);
  expect(show).toHaveAttribute("aria-pressed", "false");
});

test("A folder with no graphics has no show button", async () => {
  const scene = new SceneBuilder();
  scene.folder({}, "f").variable();
  await renderScene(scene);
  const folder = await findItemByTestId("f");

  expect(button(folder, "Folder contents")).toBeVisible();
  expect(
    within(folder).queryByRole("button", { name: FOLDER_BUTTON }),
  ).toBeNull();
});
