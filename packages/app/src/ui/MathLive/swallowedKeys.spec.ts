import { expect, test } from "vitest";
import type { MathfieldElement } from "mathlive";
import { swallowRefusedKeys } from "./swallowedKeys";

// Which keys are swallowed where is tested with real keys, in the E2E suite
// (mathfield-grammar.test.ts); these are the modifiers it cannot press.
const isSwallowed = (init: KeyboardEventInit) => {
  const mf = Object.assign(document.createElement("div"), { mode: "text" });
  swallowRefusedKeys(mf as unknown as MathfieldElement, () => {});
  const event = new KeyboardEvent("keydown", { cancelable: true, ...init });
  mf.dispatchEvent(event);
  return event.defaultPrevented;
};

test("a refused character that Option names the key by is left to MathLive", () => {
  const key = { key: "√", altKey: true };
  expect(isSwallowed(key)).toBe(false);
  // Firefox on a Mac reports Option as AltGr too.
  expect(isSwallowed({ ...key, modifierAltGraph: true })).toBe(false);
  // Windows reports AltGr as ctrl+alt.
  const altGr = { ctrlKey: true, modifierAltGraph: true };
  expect(isSwallowed({ ...key, ...altGr })).toBe(true);
});

test.each([
  { name: "alone", init: {}, swallowed: true },
  { name: "with ctrl", init: { ctrlKey: true }, swallowed: false },
  { name: "with meta", init: { metaKey: true }, swallowed: false },
  { name: "while composing", init: { isComposing: true }, swallowed: false },
  {
    name: "with AltGr, as Windows reports it",
    init: { ctrlKey: true, altKey: true, modifierAltGraph: true },
    swallowed: true,
  },
])("a refused key pressed $name", ({ init, swallowed }) => {
  expect(isSwallowed({ key: "[", ...init })).toBe(swallowed);
});
