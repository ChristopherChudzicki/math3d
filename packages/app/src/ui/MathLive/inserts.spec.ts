import { beforeAll, expect, test } from "vitest";
import type { VirtualKeyboardKeycap } from "@math3d/math-live";
import { checkGrammar } from "@math3d/math-grammar";
import mountRealMathfield from "@/test_util/realMathfield";
import { inlineShortcuts } from "./options";

/** A template as MathLive inserts it after `x`, each placeholder left empty. */
const filled = (template: string) =>
  template.replaceAll("#@", "x").replaceAll(/#[?0-9]/g, "\\placeholder{}");

const outside = (templates: string[]) =>
  templates.filter((template) => !checkGrammar(filled(template)).ok);

test("every inline shortcut expands to text inside the grammar", () => {
  expect(outside(Object.values(inlineShortcuts))).toEqual([]);
});

type Key = Partial<VirtualKeyboardKeycap>;

let keys: Key[];

beforeAll(async () => {
  // Loads the mock, whose keyboard would keep the real MathLive from defining
  // its own.
  await import("@math3d/math-live");
  Reflect.deleteProperty(window, "mathVirtualKeyboard");
  mountRealMathfield();
  // Only now: it builds its Greek page from the keyboard it finds.
  const { LAYOUTS } = await import("./keyboards");
  const { mathVirtualKeyboard } = window;
  mathVirtualKeyboard.layouts = Object.values(LAYOUTS);
  // The app's keys as MathLive makes them: "[7]" with its shift, and so on.
  keys = mathVirtualKeyboard.normalizedLayouts.flatMap(({ layers }) =>
    layers.flatMap(({ rows = [] }) => rows.flat() as Key[]),
  );
});

/** `key`, and what shift and a long press make of it. */
const forms = (key: Key | string): Key[] => {
  if (typeof key === "string") return [{ latex: key }];
  const { shift, variants } = key;
  // The name of a list MathLive keeps to itself.
  if (typeof variants === "string" && variants) {
    return [key, { insert: `the long-press list "${variants}"` }];
  }
  return [
    key,
    ...(shift ? [shift] : []),
    ...(Array.isArray(variants) ? variants : []),
  ].flatMap((form) => (form === key ? [key] : forms(form)));
};

test("every virtual-keyboard key inserts text inside the grammar", () => {
  const templates = keys
    .flatMap(forms)
    .filter(({ command, key }) => !command && !key)
    .map(({ insert, latex }) => insert || latex || "");
  // A key's own, a shift, MathLive's shift, a long press and a Greek letter.
  expect(templates).toEqual(
    expect.arrayContaining([
      "\\operatorname{unitT}\\left(#0,#1\\right)",
      "\\tau",
      "#@^7",
      "\\log",
      "\\Omega",
      "\\varphi",
    ]),
  );
  expect(outside(templates)).toEqual([]);
});

// A typed key gets MathLive's handling of that key, not an insert: the E2E
// suite (mathfield-grammar.test.ts) presses each of these.
test("only the brackets are typed as keys", () => {
  const typed = keys.flatMap(forms).flatMap(({ key }) => key || []);
  expect(typed).toEqual(["[", "]", "(", ")"]);
});
