import { renderTestApp, user, within } from "@/test_util";
import { SceneBuilder, seedDb } from "@math3d/mock-api";
import { findItemByTestId } from "@/test_util/mathItems";

const FOLDER_BUTTON = "Show folder graphics";

const renderScene = async (scene: SceneBuilder) => {
  const { key } = await seedDb.withScene(scene.json());
  return renderTestApp(`/${key}`);
};
const button = (item: HTMLElement, name: string) =>
  within(item).getByRole("button", { name });

test("The folder's button hides and shows its graphics, and leaves it open", async () => {
  const scene = new SceneBuilder();
  scene.folder({}, "f").point({}, "p");
  await renderScene(scene);
  const folder = await findItemByTestId("f");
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
  await renderScene(scene);
  const folder = await findItemByTestId("f");

  expect(button(folder, "Folder contents")).toBeVisible();
  expect(
    within(folder).queryByRole("button", { name: FOLDER_BUTTON }),
  ).toBeNull();
});
