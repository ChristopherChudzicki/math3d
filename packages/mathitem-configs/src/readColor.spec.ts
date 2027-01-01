import { expect, test } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { gradients } from "./colors";
import cssColorNames from "./cssColorNames";
import { readColor } from "./readColor";

/** A JSON file that the webserver reads too, in its tests or its color rule. */
const shared = (name: string): unknown =>
  JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "../../../webserver/scenes/schemas", name),
      "utf8",
    ),
  );

const cases = shared("color_cases.json") as {
  accepted: Record<string, string>;
  refused: string[];
  colorMaps: string[];
};

test.each(Object.entries(cases.accepted))("%j is %s", (text, hex) => {
  expect(readColor(text)).toBe(hex);
});

test.each(cases.refused)("%j isn't a color", (text) => {
  expect(readColor(text)).toBeUndefined();
});

test("the API has the same color names and color maps", () => {
  expect(Object.fromEntries(cssColorNames)).toEqual(
    shared("css_color_names.json"),
  );
  expect(Object.keys(gradients)).toEqual(cases.colorMaps);
});
