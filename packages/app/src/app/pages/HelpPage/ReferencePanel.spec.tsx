import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ReferencePanel from "./ReferencePanel";
import type { HelpDoc } from "./types";

const doc: HelpDoc = {
  id: "trig/sin",
  tags: ["trig"],
  keyboard: "sin",
  latex: "\\sin",
  summaryHtml: "The sine function.",
  detailsHtml: "<p>More about sine.</p>",
};

// "Show more" and "Show less" are deliberately one persistent element whose
// label toggles, so activating it keeps keyboard focus. This guards against a
// regression if it's ever split back into two elements swapped in/out of the
// DOM, which would drop focus to <body> on each click.
test("the show more/less toggle keeps focus when activated", async () => {
  const user = userEvent.setup();
  render(<ReferencePanel docs={[doc]} />);

  const toggle = screen.getByRole("button", { name: "Show more" });
  await user.click(toggle);
  expect(screen.getByRole("button", { name: "Show less" })).toHaveFocus();

  await user.click(screen.getByRole("button", { name: "Show less" }));
  expect(screen.getByRole("button", { name: "Show more" })).toHaveFocus();
});

test("draws the math in a doc's summary, and in its details once shown", async () => {
  const user = userEvent.setup();
  render(
    <ReferencePanel
      docs={[
        {
          ...doc,
          summaryHtml: "Sine of <math-span>x</math-span>",
          detailsHtml: "<p>Between <math-span>-1</math-span> and 1</p>",
        },
      ]}
    />,
  );
  expect(screen.getByRole("img", { name: "x" })).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Show more" }));
  expect(screen.getByRole("img", { name: "-1" })).toBeInTheDocument();
});
