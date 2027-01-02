import { expect, test } from "vitest";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import { SceneBuilder, seedDb } from "@math3d/mock-api";
import { renderTestApp, screen, user, waitFor, within } from "@/test_util";
import {
  findBtn,
  findItemByTestId,
  setupItemTest,
} from "@/test_util/mathItems";

// Where focus goes is an E2E test: jsdom has no `getAnimations`, without which
// the popover closes at once and takes focus back.
test("Duplicate adds a copy next to the object, with its settings", async () => {
  const scene = new SceneBuilder();
  const folder = scene.folder();
  folder.point({}, "before");
  folder.point({ size: "31" }, "original");
  folder.point({}, "after");
  const { key } = await seedDb.withScene(scene.json());
  const { store } = await renderTestApp(`/${key}`);
  const item = await findItemByTestId("original");
  await user.click(await findBtn(item, "More Settings"));

  await user.click(await screen.findByRole("button", { name: "Duplicate" }));

  const { items, order } = store.getState().scene;
  const siblings = Object.values(order).find((ids) => ids.includes("original"));
  const { before, original, after } = items;
  expect(siblings?.map((id) => items[id].properties)).toEqual(
    [before, original, original, after].map(({ properties }) => properties),
  );
});

test("Opening the settings focuses Close, so that a held Enter adds no copy", async () => {
  const { form } = await setupItemTest(MIT.Point);

  await user.click(await findBtn(form, "More Settings"));

  const close = await screen.findByRole("button", { name: "Close" });
  await waitFor(() => expect(close).toHaveFocus());
});

test("An axis has settings but can't be duplicated", async () => {
  await renderTestApp("/");
  await user.click(await screen.findByRole("tab", { name: "Setup" }));
  const [axisSettings] = await screen.findAllByRole("button", {
    name: "More Settings",
  });

  await user.click(axisSettings);

  const settings = await screen.findByRole("dialog", { name: "Axis Settings" });
  expect(
    within(settings).queryByRole("button", { name: "Duplicate" }),
  ).not.toBeInTheDocument();
});
