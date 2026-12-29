import React from "react";
import { expect, test } from "vitest";
import { RENDERER_PREFERENCE_KEY } from "@/services/renderer/rendererPreference";
import {
  SECOND_RENDERER,
  registerSecondRenderer,
  screen,
  user,
} from "@/test_util";
import { renderWithRouter } from "@/test_util/routerTesting";
import RendererFallback from "./RendererFallback";

test("a renderer that isn't the default offers the default", async () => {
  registerSecondRenderer();
  await renderWithRouter(
    <RendererFallback renderer={SECOND_RENDERER} message="It broke." />,
  );
  expect(screen.getByRole("alert")).toHaveTextContent("It broke.");

  await user.click(
    screen.getByRole("button", { name: "Switch to the default renderer" }),
  );

  expect(localStorage.getItem(RENDERER_PREFERENCE_KEY)).toBe("threejs");
});
