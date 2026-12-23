import { expect, test } from "vitest";
import { checkGrammar } from "@math3d/math-grammar";
import { LAYOUTS } from "./keyboards";
import { inlineShortcuts } from "./options";

/** A template as MathLive inserts it after `x`, each placeholder left empty. */
const filled = (template: string) =>
  template.replaceAll("#@", "x").replaceAll(/#[?0-9]/g, "\\placeholder{}");

const outside = (templates: string[]) =>
  templates.filter((template) => !checkGrammar(filled(template)).ok);

test("every inline shortcut expands to text inside the grammar", () => {
  expect(outside(Object.values(inlineShortcuts))).toEqual([]);
});

// MathLive's own keys, and one side of a fence, which MathLive completes.
const NOT_TEXT = /^\[.+\]$|^\\(left|right)[()[\]]$/;

test("every virtual-keyboard key inserts text inside the grammar", () => {
  type Key = string | { latex?: string; insert?: string; shift?: Key };
  const inserted = (key: Key): string[] => {
    if (typeof key === "string") return [key];
    const own = key.insert ?? key.latex;
    return [...(own ? [own] : []), ...(key.shift ? inserted(key.shift) : [])];
  };
  const templates = Object.values(LAYOUTS)
    .flatMap((layout) => (layout as { rows: Key[][] }).rows.flat())
    .flatMap(inserted)
    .filter((template) => !NOT_TEXT.test(template));
  expect(templates).toContain("\\operatorname{unitT}\\left(#0,#1\\right)");
  expect(outside(templates)).toEqual([]);
});
