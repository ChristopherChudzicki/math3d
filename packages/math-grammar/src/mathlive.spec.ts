// @vitest-environment jsdom
import { beforeAll, describe, expect, test } from "vitest";
import type { MathfieldElement } from "mathlive";
import { checkGrammar } from "./checkGrammar.ts";
import { ACCEPTED } from "./examples.ts";

const R = String.raw;

let field: MathfieldElement;

beforeAll(async () => {
  // What a field needs to mount and jsdom lacks.
  const nothing = () => {};
  globalThis.ResizeObserver = class {
    observe = nothing;

    unobserve = nothing;

    disconnect = nothing;
  };
  window.matchMedia = () =>
    ({ matches: false, addEventListener() {} }) as unknown as MediaQueryList;
  Object.defineProperty(document, "fonts", {
    value: { ready: new Promise(() => {}) },
  });
  const { MathfieldElement: Field } = await import("mathlive");
  Field.fontsDirectory = null;
  Field.soundsDirectory = null;
  field = new Field();
  document.body.append(field);
});

/** What MathLive writes back for `text` when the whole field is its own. */
const rewrite = (text: string): string => {
  field.setValue(text);
  return field.getValue("latex-unstyled");
};

describe("MathLive's rewrite of text in the grammar stays in the grammar", () => {
  test.each(Object.values(ACCEPTED).flat())('"%s"', (text) => {
    const written = rewrite(text);
    expect(checkGrammar(written), written).toEqual({ ok: true });
    expect(rewrite(written)).toBe(written);
  });
});

// ADR-0014's examples of what the grammar keeps out. A row that stops
// failing here means MathLive no longer rewrites it, and its restriction
// may be able to go.
test.each([
  ["x y", "xy"],
  [R`\sin(a(b))`, R`\sin(ab))`],
  [R`\sqrt(x^2+y^2)`, R`\sqrt{(}x^2+y^2)`],
  [R`\left\lbrack1,2\right\rbrack*2`, R`\left\lbrack1,2\right.2`],
])("MathLive rewrites %s, outside the grammar, as %s", (text, written) => {
  expect(rewrite(text)).toBe(written);
});
