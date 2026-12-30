import { expect, test } from "vitest";
import needsDarkIcon from "./needsDarkIcon";

test.each([
  { color: "#f1c40f", dark: true, note: "yellow" },
  { color: "#e67e22", dark: true, note: "orange, just too light for white" },
  { color: "#3090ff", dark: false, note: "the default blue, just dark enough" },
])("needsDarkIcon is $dark for $note", ({ color, dark }) => {
  expect(needsDarkIcon(color)).toBe(dark);
});
