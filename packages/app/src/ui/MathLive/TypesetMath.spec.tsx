import React from "react";
import { isInaccessible, render, screen } from "@testing-library/react";
import { convertLatexToMarkup } from "mathlive";
import TypesetMath from "./TypesetMath";

test("LaTeX that MathLive refuses shows as text", () => {
  vi.mocked(convertLatexToMarkup).mockImplementationOnce(() => {
    throw new TypeError("Invalid URL");
  });
  render(<TypesetMath latex="\href{foo}{x}" />);
  expect(isInaccessible(screen.getByText("\\href{foo}{x}"))).toBe(false);
});
