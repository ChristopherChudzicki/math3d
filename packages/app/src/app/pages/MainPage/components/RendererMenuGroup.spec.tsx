import React from "react";
import { expect, test } from "vitest";
import { Menu } from "@/ui/Menu";
import { useRendererPreference } from "@/services/renderer/rendererPreference";
import { registerSecondRenderer, screen, user, within } from "@/test_util";
import { renderWithRouter } from "@/test_util/routerTesting";
import RendererMenuGroup from "./RendererMenuGroup";

const Preference: React.FC = () => (
  <output>{useRendererPreference() ?? "unset"}</output>
);

const openMenu = async () => {
  await renderWithRouter(
    <>
      <Preference />
      <Menu.Root>
        <Menu.Trigger>Menu</Menu.Trigger>
        <Menu.Popup>
          <RendererMenuGroup />
          <Menu.Item>About</Menu.Item>
        </Menu.Popup>
      </Menu.Root>
    </>,
  );
  await user.click(screen.getByRole("button", { name: "Menu" }));
  await screen.findByRole("menuitem", { name: "About" });
};

test("offers the renderers, the one drawing checked, and stores a choice", async () => {
  registerSecondRenderer();
  await openMenu();

  const group = screen.getByRole("group", { name: "Renderer" });
  const first = within(group).getByRole("menuitemradio", { name: "Default" });
  const second = within(group).getByRole("menuitemradio", {
    name: "Second (test)",
  });
  expect(first).toBeChecked();
  expect(second).not.toBeChecked();

  await user.click(second);
  expect(screen.getByRole("status")).toHaveTextContent("second");
});

// Delete this once a second renderer is listed.
test("offers nothing while there is one renderer", async () => {
  await openMenu();

  expect(screen.queryByRole("group", { name: "Renderer" })).toBeNull();
  expect(screen.queryByRole("separator")).toBeNull();
});
