import { createRequire } from "node:module";
import { beforeAll, expect, test } from "vitest";
import type { MathfieldElement, Selector } from "mathlive";
import { checkGrammar } from "@math3d/math-grammar";
import { grammarKeybindings } from "./keybindings";

let field: MathfieldElement;

beforeAll(() => {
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
  // And what a command needs: it scrolls to the caret, and plays a sound when
  // the caret can't move.
  Element.prototype.scroll = nothing;
  globalThis.AudioContext = class {
    state = "running";
  } as unknown as typeof AudioContext;
  // The real MathLive, which setupTests.ts mocks, in its browser build: an
  // import here would resolve to the `node` one, which cannot make a field.
  const { MathfieldElement: Field } = createRequire(__filename)(
    "mathlive",
  ) as typeof import("mathlive");
  Field.fontsDirectory = null;
  Field.plonkSound = null;
  field = new Field();
  document.body.append(field);
});

// A sweep over MathLive's own list, so that a binding a MathLive upgrade adds
// is run too. That a key reaches its binding is tested in the E2E suite.
test("no key binding left by grammarKeybindings writes text outside the grammar", () => {
  // Each start, with the atom the caret follows (none: the field's start).
  const starts = [
    { latex: "", after: "" },
    { latex: "x", after: "x" },
    {
      latex: String.raw`\begin{cases}a&b\\c&\text{otherwise}\end{cases}`,
      after: "a",
    },
  ];
  // Left out: commands that reach outside the field (the clipboard, speech, a
  // menu, a keyboard), and the caret's moves up and down, which measure the
  // drawn field and throw in jsdom.
  const LEFT_OUT = /Clipboard|^speak|^toggle|^(move|extendSelection)(Up|Down)/;
  const bindings = grammarKeybindings(field.keybindings).filter(
    ({ command }) => !LEFT_OUT.test(`${command}`),
  );
  const written: string[] = [];
  const outside: string[] = [];
  bindings.forEach(({ key, command }) => {
    starts.forEach(({ latex, after }) => {
      field.setValue(latex);
      const offsets = Array.from({ length: field.lastOffset + 1 }, (_, i) => i);
      field.position =
        offsets.find((o) => field.getElementInfo(o)?.latex === after) ?? 0;
      // An earlier command may have switched it.
      field.mode = "math";
      field.executeCommand(command as Selector);
      const value = field.getValue();
      written.push(value);
      if (!checkGrammar(value).ok) {
        outside.push(`${key} (${command}) after "${latex}" gives ${value}`);
      }
    });
  });
  // alt+p, so the commands above did run.
  expect(written).toContain(String.raw`x\pi`);
  expect(outside).toEqual([]);
});
