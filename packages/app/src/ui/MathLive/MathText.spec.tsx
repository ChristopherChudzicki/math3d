import React from "react";
import { render, screen } from "@testing-library/react";
import MathText from "./MathText";

test("typesets each \\(…\\) span", () => {
  render(<MathText text={"Undefined symbols \\(a_{1}\\), \\(b\\)"} />);
  ["a_{1}", "b"].forEach((latex) => {
    expect(screen.getByRole("img", { name: latex })).toBeInTheDocument();
  });
});

test("a span with a command no message writes shows its LaTeX as text", () => {
  render(<MathText text={"Bad \\(\\htmlId{root}{x}\\)"} />);
  expect(screen.getByText("Bad \\htmlId{root}{x}")).toBeInTheDocument();
});
