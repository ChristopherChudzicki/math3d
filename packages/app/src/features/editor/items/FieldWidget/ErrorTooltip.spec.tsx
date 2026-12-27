import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import ErrorTooltip from "./ErrorTooltip";

test("an error that comes back after its focused message closed isn't shown", async () => {
  const field = <input aria-label="Value" />;
  const failing = (
    <ErrorTooltip error={new Error("Oops")}>{field}</ErrorTooltip>
  );
  const { rerender } = render(failing);
  act(() => screen.getByRole("textbox").focus());
  const message = await screen.findByRole("tooltip");
  act(() => message.focus());

  // As a playing slider can make happen.
  rerender(<ErrorTooltip>{field}</ErrorTooltip>);
  await waitFor(() => expect(message).not.toBeInTheDocument());
  rerender(failing);

  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});
