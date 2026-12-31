import { MathItemType as MIT } from "@math3d/mathitem-configs";
import { screen, user } from "@/test_util";
import { findBtn, setupItemTest } from "@/test_util/mathItems";

test("Choosing Once in a slider's Playback dropdown stores it", async () => {
  const { form, item, store } = await setupItemTest(MIT.VariableSlider);
  await user.click(await findBtn(form, "More Settings"));
  const select = await screen.findByRole("combobox", { name: "Playback" });
  expect(select).toHaveTextContent("Loop");

  await user.click(select);
  expect(await screen.findByRole("listbox")).toHaveAccessibleName("Playback");
  await user.click(await screen.findByRole("option", { name: "Once" }));

  expect(select).toHaveTextContent("Once");
  expect(store.getState().scene.items[item.id].properties).toMatchObject({
    playback: "once",
  });
});
