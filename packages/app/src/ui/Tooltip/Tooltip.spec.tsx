import { render, screen, waitFor } from "@testing-library/react";
import user from "@testing-library/user-event";
import { Tooltip } from ".";

test("describes its trigger while open", async () => {
  render(
    <Tooltip.Root>
      <Tooltip.Trigger>Show Graphic</Tooltip.Trigger>
      <Tooltip.Popup>Press and hold to change color</Tooltip.Popup>
    </Tooltip.Root>,
  );
  const trigger = screen.getByRole("button", { name: "Show Graphic" });
  expect(trigger).not.toHaveAttribute("aria-describedby");

  await user.hover(trigger);

  const tooltip = await screen.findByRole("tooltip");
  expect(tooltip).toHaveTextContent("Press and hold to change color");
  expect(trigger).toHaveAccessibleDescription("Press and hold to change color");

  await user.unhover(trigger);

  await waitFor(() => expect(tooltip).not.toBeInTheDocument());
  expect(trigger).not.toHaveAttribute("aria-describedby");
});

test("a closed description describes the trigger until the tooltip opens", async () => {
  render(
    <Tooltip.Root>
      <Tooltip.Trigger closedDescription="Folder is hidden.">
        Show Graphic
      </Tooltip.Trigger>
      <Tooltip.Popup>Folder is hidden. Click to show it.</Tooltip.Popup>
    </Tooltip.Root>,
  );
  const trigger = screen.getByRole("button", { name: "Show Graphic" });
  expect(trigger).toHaveAccessibleDescription("Folder is hidden.");

  await user.hover(trigger);

  await waitFor(() =>
    expect(trigger).toHaveAccessibleDescription(
      "Folder is hidden. Click to show it.",
    ),
  );
});
