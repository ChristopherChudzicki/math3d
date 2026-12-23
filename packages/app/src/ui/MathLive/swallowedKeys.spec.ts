import { expect, test } from "vitest";
import type { MathfieldElement } from "mathlive";
import { handleSwallowedKeydown } from "./swallowedKeys";

// Which keys are swallowed where is tested with real keys, in the E2E suite
// (mathfield-grammar.test.ts); these are the modifiers it cannot press.
const isSwallowed = (init: KeyboardEventInit) => {
  const mf = { mode: "text" } as MathfieldElement;
  const event = new KeyboardEvent("keydown", { cancelable: true, ...init });
  handleSwallowedKeydown(mf, event);
  return event.defaultPrevented;
};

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
