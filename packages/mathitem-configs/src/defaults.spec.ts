import { expect, test } from "vitest";
import { checkGrammar } from "@math3d/math-grammar";
import { mathItemConfigs, WidgetType } from "./configs";

/** Every string in a value, however deeply nested. */
const strings = (value: unknown): string[] => {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(strings);
  }
  return [];
};

/** The widgets of properties that are not math; the parser reads the others. */
const PLAIN_WIDGETS = new Set([
  WidgetType.Color,
  WidgetType.AutosizeText,
  WidgetType.Text,
  WidgetType.Custom,
  WidgetType.Select,
]);

// The parser reports text outside the grammar, so a new item would show an error.
test.each(Object.values(mathItemConfigs))(
  "every math default of $type is in the grammar for stored math",
  (config) => {
    const defaults = new Map(Object.entries(config.make("id").properties));
    const refused = Object.values(config.properties)
      .filter(({ widget }) => !PLAIN_WIDGETS.has(widget))
      .flatMap(({ name }) => strings(defaults.get(name)))
      .filter((text) => !checkGrammar(text).ok);
    expect(refused).toEqual([]);
  },
);
