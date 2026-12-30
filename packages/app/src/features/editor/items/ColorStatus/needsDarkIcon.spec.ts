import { expect, test } from "vitest";
import needsDarkIcon from "./needsDarkIcon";

test.each([
  { color: "#f1c40f", dark: true, note: "yellow" },
  { color: "#e67e22", dark: true, note: "orange, just too light for white" },
  { color: "#3090ff", dark: false, note: "the default blue, just dark enough" },
  { color: "navy", dark: false, note: "a color that isn't a hex code" },
  { color: "rgba(0, 0, 0, 0.1)", dark: true, note: "a nearly clear black" },
])("needsDarkIcon is $dark for $note", ({ color, dark }) => {
  expect(needsDarkIcon(color)).toBe(dark);
});
