import { MathItemType as MIT } from "@math3d/mathitem-configs";
import { screen, user, userWaits, waitFor } from "@/test_util";
import { findBtn, setupItemTest } from "@/test_util/mathItems";

const openPlayback = async () => {
  const { form, item, store } = await setupItemTest(MIT.VariableSlider);
  await user.click(await findBtn(form, "More Settings"));
  const select = await screen.findByRole("combobox", { name: "Playback" });
  await user.click(select);
  await screen.findByRole("listbox", { name: "Playback" });
  return { item, store, select };
};

test("Choosing Once in a slider's Playback dropdown stores it", async () => {
  const { item, store, select } = await openPlayback();
  expect(select).toHaveTextContent("Loop");

  await user.click(screen.getByRole("option", { name: "Once" }));

  expect(select).toHaveTextContent("Once");
  expect(store.getState().scene.items[item.id].properties).toMatchObject({
    playback: "once",
  });
});

test("Picking the option already chosen isn't an edit", async () => {
  const { store } = await openPlayback();

  await user.click(screen.getByRole("option", { name: "Loop" }));

  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  expect(store.getState().scene.dirty).toBe(false);
});

test("Holding an option doesn't drag the slider", async () => {
  const { item } = await openPlayback();

  await user.pointer({
    keys: "[MouseLeft>]",
    target: screen.getByRole("option", { name: "Once" }),
  });
  await userWaits(300);

  // While dragged, an item is drawn twice.
  expect(screen.getAllByTestId(`settings-${item.id}`)).toHaveLength(1);
});
