import React from "react";
import { render, screen } from "@testing-library/react";
import StaticMath from "./StaticMath";

test("speaks a bare `true` as a word, and leaves one in \\text{} alone", () => {
  render(<StaticMath value="[true, \text{true}]" />);
  expect(
    screen.getByText("[\\text{true}, \\text{true}]", {
      ignore: "[aria-hidden] *",
    }),
  ).toBeInTheDocument();
});
