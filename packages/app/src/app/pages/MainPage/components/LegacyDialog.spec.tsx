import { test, expect } from "vitest";
import { renderTestApp, screen, user, waitFor, within } from "@/test_util";
import { navigateTo } from "@/test_util/routerTesting";
import { makeItem, seedDb } from "@math3d/mock-api";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import { findItemByTestId } from "@/test_util/mathItems";

test.each([
  { isLegacy: true, case: "is" },
  { isLegacy: false, case: "is not" },
])(
  "Older scene button $case rendered when isLegacy=$isLegacy",
  async ({ isLegacy }) => {
    const item = makeItem(MIT.Point);
    const scene = await seedDb.withSceneFromItems([item], { isLegacy });
    await renderTestApp(`/${scene.key}`);

    await findItemByTestId(item.id);
    const legacyButton = screen.queryByRole("button", { name: "Older scene" });
    expect(!!legacyButton).toBe(isLegacy);
  },
);

test("the dialog links to the scene on the old version, and closes", async () => {
  const item = makeItem(MIT.Point);
  const scene = await seedDb.withSceneFromItems([item], { isLegacy: true });
  await renderTestApp(`/${scene.key}`);

  const legacyButton = await screen.findByRole("button", {
    name: "Older scene",
  });
  await user.click(legacyButton);

  const dialog = await screen.findByRole("dialog", { name: "Older scene" });
  expect(dialog).toBeVisible();
  expect(
    within(dialog).getByRole("link", {
      name: "compare it with the old version",
    }),
  ).toHaveAttribute(
    "href",
    `${import.meta.env.VITE_LEGACY_APP_BASE_URL}/${scene.key}`,
  );

  await user.click(within(dialog).getByRole("button", { name: "OK" }));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(legacyButton).toHaveFocus();
});

test("leaving the dialog open on one legacy scene does not pop it open on a different legacy scene navigated to client-side", async () => {
  const itemA = makeItem(MIT.Point);
  const sceneA = await seedDb.withSceneFromItems([itemA], { isLegacy: true });
  const itemB = makeItem(MIT.Point);
  const sceneB = await seedDb.withSceneFromItems([itemB], { isLegacy: true });

  // Cached, B shows at once; while it loads, the dialog isn't rendered at all.
  const { router } = await renderTestApp(`/${sceneB.key}`);
  await findItemByTestId(itemB.id);
  await navigateTo(router, `/${sceneA.key}`);
  await findItemByTestId(itemA.id);
  const legacyButton = await screen.findByRole("button", {
    name: "Older scene",
  });
  await user.click(legacyButton);
  const dialog = await screen.findByRole("dialog", { name: "Older scene" });

  await navigateTo(router, `/${sceneB.key}`);
  await findItemByTestId(itemB.id);

  await waitFor(() => expect(dialog).not.toBeInTheDocument());
});
