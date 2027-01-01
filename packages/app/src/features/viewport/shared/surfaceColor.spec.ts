import { explicitColorFunc, gridlineColor } from "./surfaceColor";

test("an explicit surface's color function reads only the coordinates", () => {
  const color = explicitColorFunc((x, y, z) => 100 * x + 10 * y + z);
  expect(color(1, 2, 3, 7, 8)).toBe(123);
});

test.each([
  ["#3090ff", "#0062d3"],
  ["#f1c40f", "#987b09"],
  ["#2c3e50", "#131b23"],
  ["#aaddff", "#75c8ff"],
  ["#000000", "#000000"],
  ["#ffffff", "#ffffff"],
])("a %s surface's gridlines are %s, as in math3d-react", (color, line) => {
  expect(gridlineColor(color)).toBe(line);
});

test("a surface whose color can't be read has the default blue's gridlines", () => {
  expect(gridlineColor("blurple")).toBe(gridlineColor("#3090ff"));
});
