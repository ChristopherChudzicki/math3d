import React from "react";
import { expect, test } from "vitest";
import { RENDERER_SETTING_ID } from "@/services/renderer/focusRendererSetting";
import {
  SECOND_RENDERER,
  registerSecondRenderer,
  screen,
  storeRendererPreference,
  user,
  waitFor,
} from "@/test_util";
import { renderWithRouter } from "@/test_util/routerTesting";
import RendererPill from "./RendererPill";

test("the pill explains the renderer and switches back, focusing the menu trigger", async () => {
  registerSecondRenderer();
  storeRendererPreference(SECOND_RENDERER);
  await renderWithRouter(
    <>
      <button type="button" id={RENDERER_SETTING_ID}>
        Menu
      </button>
      <RendererPill />
    </>,
  );

  await user.click(screen.getByRole("button", { name: "Second renderer" }));
  const popover = await screen.findByRole("dialog", {
    name: "Second renderer",
  });
  expect(popover).toHaveTextContent(
    "You're using the second renderer. You can also change this in the menu.",
  );

  await user.click(
    screen.getByRole("button", { name: "Switch to the default renderer" }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Second renderer" }),
    ).toBeNull(),
  );
  expect(screen.getByRole("button", { name: "Menu" })).toHaveFocus();
});
