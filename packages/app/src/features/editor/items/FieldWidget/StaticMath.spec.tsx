import React from "react";
import { render, screen } from "@testing-library/react";
import StaticMath from "./StaticMath";

test("shows a bare `true` as a word, and leaves one in \\text{} alone", () => {
  render(<StaticMath value="[true, \text{true}]" />);
  expect(
    screen.getByRole("img", { name: "[\\text{true}, \\text{true}]" }),
  ).toBeInTheDocument();
});
